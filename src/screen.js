// Screens a portfolio: locate each asset, read the hazard grids, score every hazard for every horizon,
// and summarise. All scoring is server-side; the card and the exports only display it.
import { Reader, GRIDS } from "./grids.js";
import { HAZARDS, MONEY_HAZARDS, FLOOD_RINGS, scoreLocation, overall } from "./hazards.js";
import { HORIZONS, BANDS, SCENARIOS, FAMILIES, YEARS, KEY_HORIZONS, LINKS, ATTRIBUTION, APP, LIMITS, VAR, partsText } from "./config.js";
import { assetClass, jrcRegion, tcRegion, presentValue, CLASS_LIST, CONTINENT_LABEL } from "./impacts.js";
import { jrcPick, riverReading, cellDepth, mapNote, jumpLine, jumpNames, LEFT_NOTE, NO_CHANGE_NOTE, BELOW_TODAY_NOTE, JRC_WINDOW, RIVER_MAP } from "./river.js";
import { cleanAssets } from "./input.js";
import { unreadNote, mixedCurrencies, mixedNote, splitAsset, valuesFit } from "./sums.js";
import { locateAll, countryCode, centreNote, streetNote, problemText } from "./geocode.js";
import { BASIS_NOTE } from "./exports.js";
import { DOWNTIME_NOTE } from "./charts.js";
import { BUILD } from "./changes.js";

const COUNTRIES = GRIDS.clim.countries || [];
const SHORT = { "United States of America": "United States", "Dem. Rep. Congo": "DR Congo", "Central African Rep.": "Central African Republic",
  "Dominican Rep.": "Dominican Republic", "Bosnia and Herz.": "Bosnia and Herzegovina", "Eq. Guinea": "Equatorial Guinea", "S. Sudan": "South Sudan" };
const nameOfCode = (iso) => { const n = (COUNTRIES.find((c) => c[0] === iso) || [])[1] || null; return SHORT[n] || n; };

// METHOD.scenarios in parts, tagged as config.js's partsText reads them (c166): the whole text everywhere but the hazard PDF,
// which prints the parts that bear on its hazard (scenariosFor). A part goes to the hazards whose scores, figures or flags it
// describes; a new sentence is tagged here.
const FLOODS = ["river_flood", "coastal_flood", "sea_level_rise"];              // read the flood maps
const INDICATORS = ["wildfire", "extreme_heat", "temperature_rise", "precipitation_change", "drought"];   // read the climate indicators
export const SCENARIO_PARTS = [
  { head: "Today uses each dataset's baseline (", tail: ").", items: [
    { text: "flood maps: JRC 90 m river maps (GloFAS v4 reanalysis; JRC does not state the years, and the reanalysis starts in 1979) with Aqueduct's change from its 1980 baseline for future views, so part of the change to 2030 may be counted twice, Aqueduct's 1980 climate where the 90 m maps are not used, and present-day sea level for coasts", hazards: FLOODS },
    { text: "climate indicators 1995-2014", hazards: INDICATORS },
    { text: "cyclones 1980-2024", hazards: ["tropical_cyclone"] },
    { text: "wildfire 2001-2020", hazards: ["wildfire"] },
  ] },
  { text: "Futures are 2030 (2020-2039), 2050 (2040-2059) and 2100 (2080-2099).", hazards: "all" },
  { text: "SSP views use CMIP6 (SSP1-2.6, SSP2-4.5, SSP5-8.5, World Bank CCKP); RCP views use CMIP5 (RCP2.6, RCP4.5, RCP8.5, IPCC AR6 Atlas, median of 21 to 29 models, on a 2 degree grid) added to the same 1995-2014 baseline.", hazards: INDICATORS },
  { text: "Future flood maps exist only for RCP4.5 and RCP8.5, to 2080: SSP2-4.5 and SSP5-8.5 views use the matching RCP, SSP1-2.6 and RCP2.6 use RCP4.5, and 2100 uses 2080, for flooding and sea level rise alike.", hazards: FLOODS },
  { text: "Where the CMIP5 dataset used here has no data (days above 30 C, heat index days, tropical nights, SPEI-12, sea level, fire weather), RCP views use the matching SSP (the same nominal forcing in 2100).", hazards: ["wildfire", "extreme_heat", "drought", "sea_level_rise"] },
  { text: "Future cyclone damage scales STORM's one future run (SSP5-8.5, 2015-2050) by global warming, up to that run's own change and no further; RCP views use the matching SSP's warming.", hazards: ["tropical_cyclone"] },
  { text: "All of these are stand-ins: the card flags these.", hazards: ["river_flood", "coastal_flood", "tropical_cyclone", "wildfire", "extreme_heat", "drought", "sea_level_rise"] },
  { text: "Temperature rise is the median of the climate models at the asset's location, measured from 1995-2014.", hazards: ["temperature_rise"] },
  { text: "It is not the IPCC's assessed global warming (AR6 Working Group I, Table 4.5), which puts 1995-2014 about 0.85 C above 1850-1900 for the world as a whole.", hazards: ["temperature_rise"] },
  // c193 (no short downpours; research points to those increasing) and c213 (the change may read low). The last sentence is to
  // be revised when c213's test is in.
  { text: "The wettest 5 days are a multi-day total from global climate models, not a measure of short downpours. Research points to those increasing; this tool does not estimate that. The change in the wettest 5 days may read low: averaged over IPCC regions, the high scenario's change by 2100 is below the IPCC's lower bound for 4 C of warming in most of the 13 regions AFC tested, and the reason is not known.", hazards: ["precipitation_change"] },
  { text: "The highest scenario of the newest set (CMIP7) is expected to give less forcing than SSP5-8.5 (van Vuuren et al. 2026).", hazards: "all" },
  { text: "A hazard can score lower under a higher scenario than under the next lower one for the same year: scores follow the data and are not put in order. Where that happens, a note says so in the asset's detail in the card, the Notes columns of the CSV and Excel files, and the hazard PDFs.", hazards: "all" },   // c041
  { text: "IPCC AR6 projects \"no discernible differences\" in precipitation changes between SSPs in 2021-2040 (Working Group I, Chapter 4, page 556).", hazards: ["precipitation_change"] },   // c041
];
export const scenariosFor = (hazard) => partsText(SCENARIO_PARTS, hazard);

export const METHOD = {
  scale: "Every hazard is scored on five bands: 1 Very low, 2 Low, 3 Medium, 4 High, 5 Very high. The overall score for an asset is its highest hazard score for that time horizon, leaving out two indicators, which are scored and shown but not counted: temperature rise (background warming) and sea level rise (where the site stands in the coastal flood map of that view, which coastal flooding already scores).",
  scenarios: partsText(SCENARIO_PARTS),
  impacts: `Impacts are expected annual figures. Damage: flood depths at return periods of 2 to 1000 years through the JRC depth-damage curves for the asset's occupancy and continent (40% of a building treated as undamageable), after the local flood protection standards (FLOPROS river layer; coastal where its design or policy layers give one for the area or within 0.75 degree), with the figure without defences in the card, Excel and the flood PDFs; cyclone winds at return periods of 10 to 1000 years (STORM) through the Emanuel wind curve with Eberenz et al. regional calibration; wildfire as the chance of burning a year (damped in densely populated places) times an assumed 11% loss given fire. ` +
    `Disruption: downtime days from FEMA Hazus full restoration times for floods (repair, drying out, inspections and permits, waiting for a contractor, and hazardous materials where Hazus counts them) and recovery times for wind and fire, and working days lost to heat from the Foster et al. work capacity curve, which AFC uses for moderate work (warehouses, assumed 25% air-conditioned, and industry, 50%) and shifts for light work (offices, retail, hotels, hospitals, clinics and data centres, 90%) and heavy outdoor work (agriculture). Operations lost = downtime days net of Hazus output recapture (none for data centres: AFC's judgement, as a data centre's lost hours of service are not made up later) / 365 + heat days lost / 250 x ${VAR.heatLabourShare * 100}% (a typical labour share of revenue). Flood downtime is the time to full restoration, not days closed: a building may be used, or trade, before then, and operations lost still counts every one of those days, net of recapture. Days affected by a flood count only the days the water is assumed to stay (3 for rivers, 1 for coasts), times the yearly chance of a flood.`,
  var: `Value at risk: expected annual damage x asset value, plus operations lost x annual revenue where a revenue column is given. It covers the asset's own damage and lost operations only: losses at suppliers, customers, utilities or other sites are left out. Present value to 2050 and to 2100 sums the expected annual losses from ${VAR.startYear}, interpolated between today, 2030, 2050 and 2100 (2090 mid-point) and discounted at the ${VAR.discountText}; damage over a horizon is capped at the asset's value. ` +
    "That total includes the loss the asset already faces at today's climate. The climate change part is the total minus what today's annual loss would add up to over the same years; the files also give the sums undiscounted. " +
    "The climate change part is measured from each dataset's baseline (1980 for the flood maps), so it includes change that has already happened, and for coastal flooding it also includes the land subsidence in the future maps. " +
    "The 1-in-100 event damage is the damage at the 1-in-100-year river or coastal flood depth, or cyclone wind, at the asset (after flood protection), for the worst of those hazards: a single severe event, not an annual average; it leaves out wildfire and heat, and it is not added across hazards or assets. " +
    "The 1-in-200 event damage is the same figure at 1 in 200 years, given in the files to two significant figures and never below the 1-in-100 figure beside it. The 1 km flood maps have no 200-year map, so there the depth is read between the 100 and 1000-year maps and is less certain. " +
    "A flood damage of 0 in either figure can mean that the map is dry at the asset, or that the protection standard is that return period or higher; it does not mean the asset cannot flood. " +
    "A flood event rarer than the protection standard is counted as if the defences were not there, and the standard is one figure for a region. " +
    "Each is one event at one asset, not a forecast, and not a portfolio's 1-in-100 or 1-in-200 loss. " +
    "Portfolio figures are simple sums; they do not allow for one event hitting several assets.",
  limits: [
    "Indicative screening for portfolio prioritisation, of the kind used in TCFD and ISSB (IFRS S2) disclosures. It is not a site-specific risk assessment, a flood risk assessment or a valuation.",
    "Each asset is a single point. Flood maps are on a 90 m grid for rivers (1 km where it is not used) and a 1 km grid for coasts, and climate indicators on a 25 km grid, so local features (defences, drainage, ground levels, building design) are not represented.",
    "River and coastal flood maps show depths without local defences, and the flood scores use those depths. FLOPROS protection standards lower only the flood damage, downtime, days affected and value at risk: for rivers, the recorded design or policy standard, else in most places one modelled from national income and flood risk; for coasts, the higher of the recorded design and policy standards, each at the top of its published range, else the highest among the nearest recorded areas within 0.75 degree (about 80 km), else none (which can mean no record rather than no defences). On coasts, taking the top of the range, the higher standard and the highest neighbour each lean towards lower damage. Surface water (pluvial) flooding and groundwater are not included, so an asset outside the mapped flood areas can still flood. In every future view the protection standard stays at today's return period, which assumes defences are raised as floods grow; where floods grow, defences kept at today's height would give higher future damage than shown. Damage counts nothing up to the protection standard and the full mapped depth beyond it, so an overtopped defence that still holds back water is counted as absent. A preprint finds that, against a hydraulic model, this overstates flooding, most just above the design level (Lasch et al. 2026: mainly flooded urban area, not damage). For rivers in Europe FLOPROS can be optimistic, which would make damage too low: it gives 100 years for England outside London, while the Environment Agency's own standards for England average 30 by dike length (Paprotny et al. 2025). That study's model gives damaging flooding somewhere in a region about once every 22 years on average, against 186 in FLOPROS; this is not a design standard or the chance at one site, its skill is moderate and it covers Europe only. Neither effect has been sized.",
    "Small rivers and streams are not in the river flood maps. The 90 m map (JRC) models only rivers that drain more than 500 km2, and the 1 km map (WRI Aqueduct), used where the 90 m map is not, floods land only from rivers above a size threshold, so a Very low river flood score can mean the nearby river is not modelled, not that it cannot flood. For scale, a finer global model (SFINCS, 30 m terrain) found on average 42% of the observed flooded pixels in basins with an upstream area under 50 km2, against 62% at 1,000 km2 or more (Sadana et al. 2026). It includes many of these rivers and the engine's maps do not, so they are likely to find less; their own figure has not been measured. Google's Earth Engine data catalogue advises that the 1 km maps are not suitable for property-level flood mapping, for flat lowland rivers (the simplified method leaves out backwater) or for assessing the effect of bridges, levees and weirs. Where the 1 km river map has no value at a point (on water or at the shore) and no flood is mapped within about 1 km, the river score is Very low by default and its text says there is no river flood data. Today's river map and the future river maps come from different model runs, so a change from Today to a future view mixes the change of run with the change in climate, and a fall is not to be read as less risk from the climate. Where a future view reads lower in depth, score or damage (to 3 decimals of a percent), the asset's detail in the card, the CSV and Excel files and the hazard PDFs say so. Global river flood maps often disagree on where floods reach, so another map may differ here: check the national or local flood map.",
    "Coastal flood maps use modelled extreme sea levels on a global 1 km terrain model and leave out waves. Today's coastal map includes no land subsidence; the 2030, 2050 and 2080 maps add subsidence modelled from groundwater extraction, not measured, so a coastal city sinking faster than modelled can flood sooner and deeper than shown. A Very low coastal flood score means only that the 1 km map shows no 1-in-100-year flood at the point or within about 1 km, or has no value there, as over water. It does not mean that the site cannot flood. The map is dry at points in Miami, Galveston, Annapolis and Norfolk that FEMA's flood map puts in the 1% a year flood area (Zone AE). A wet square can also be too shallow: at some places on the English coast it reads about 2 m or more below the depth that the Environment Agency's 1-in-100-year sea level gives at the same ground height. A mapped depth of more than 1 cm and under 15 cm is stored as 0.1 m. A depth read as 0.1 m scores Medium, but deeper water in the squares touching the asset's can make the score higher. Section 7 of AFC's methodology lists the points checked. The cause is not known. The sea level rise score reads the same map. Where the asset's square is wet in the 1-in-100-year map, the depth read at the asset is the mean of the wet squares among it and the eight touching it. Check the national or local flood map.",
    "The local sea level rise figure is the median of the IPCC AR6 projections. It includes long-term land motion as one constant rate at each place, estimated from tide gauges, so fast local sinking, for example where groundwater is pumped, can be missing and the rise there can be greater than shown. The sea level rise score does not use this figure: it comes from the coastal flood maps, whose subsidence is modelled separately. The figure is a smoothed value from a 1 degree grid, so it need not equal the IPCC's value at the nearest tide gauge. The coastal flood maps were made with an earlier sea level projection, as their method paper describes, so the mapped depth does not follow from this figure. The metres do not show how much more often an extreme sea level will be reached; how much high waters vary there matters too.",
    "Wind covers tropical cyclones only. Extratropical windstorms, such as the European winter storms that are a major cause of insurance losses, are not modelled, so a Very low tropical cyclone score says nothing about wind risk in Europe or at other high latitudes.",
    "Climate projections are the median of the model ensemble; individual models and years vary widely around it.",
    "Damage and disruption use generic published curves by asset type (wildfire: an assumed loss rate), not the building's design, contents or insurance. Flood damage assumes no raised floor, 40% of the value never damaged, and defences that hold to their standard (methodology, section 5); a breach or failure in a smaller flood is not counted. Results are orders of magnitude for comparing assets, not loss estimates.",
    "Temperature rise, rainfall change and drought are scored as changes from 1995-2014. Sea level rise is scored by where the site stands in the coastal flood map of that view, with the local rise beside it for information; it is not a score of the change, and it is not counted in the overall score, because coastal flooding already scores the same map. None of the four is converted into money, apart from their effect on flooding and heat.",
    "The wildfire score rests on how much of the land round the site burns in a year, not on how often buildings burn. Summed over the eastern United States (the Midwest, Northeast and Southeast) and the Southern Great Plains (Kansas, Oklahoma and Texas), the wildfire damage figure is far above recorded building losses. Planned burning, which the figure counts, is a likely reason in the east (methodology, section 7).",
    "Today's count of days above 35 C is the median of climate models on squares of about 25 km, not a weather station's record, and it can be lower than a station in the square records. ERA5, a global weather reanalysis on squares of similar size, counts no days above 35 C at Mumbai airport, where the weather station does record them (Rasmussen 2026); the engine's square there, which is mostly sea, also reads 0. At ten hot United States stations chosen as test sites, the engine's count lies between the station's days at or above 37.8 C and its days at or above 32.2 C, which is a wide allowance. AFC's checks at other stations are not published yet. Why a count reads low is not known, and not every count does. So a Very low or Low heat score does not show that days above 35 C are rare at the site: check the national weather service's station record.",
    "Damage, downtime and value at risk are the asset's own: losses at suppliers, customers, utilities or other sites, or from a cut access road, power or water supply, are left out.",
    "Hazards not screened include hail, extreme cold, landslides, ground movement under the building (shrink-swell clay, mining, sinkholes), surface water and groundwater flooding, and extratropical windstorms: the scores say nothing about them.",
    "Working days lost to heat count people's lost working time only: equipment that stops or runs below its rating in heat, and power output lost to warm cooling water or low water, are not counted. For power stations, data centres, substations and process plant, the figure is not a measure of the heat risk to the equipment.",
  ],
};

// Which hazards each of METHOD.limits applies to, in the same order: "all", or a list of hazard ids. The hazard PDF (report.js)
// prints the limits that apply to its hazard. The list is by position: a limit added to METHOD.limits is tagged here at the same
// place, and the tests of c004 and c064 pin the result. A test fails if the lists differ in length. The tag "portfolio" (c106)
// marks a limit about the whole screening: it holds none of the hazard ids, so no hazard PDF prints it.
export const LIMIT_HAZARDS = [
  "all",                                                                                 // indicative screening
  "all",                                                                                 // single point; 1 km and 25 km grids
  ["river_flood", "coastal_flood", "sea_level_rise"],                                    // flood maps without local defences (sea level reads the undefended coastal map)
  ["river_flood"],                                                                       // small rivers not modelled; the 1 km maps' advised unsuitable uses (c064); Today and futures from different runs (c039); global maps disagree (c212)
  ["coastal_flood", "sea_level_rise"],                                                   // coastal maps: modelled sea levels, no waves, modelled subsidence
  ["sea_level_rise"],                                                                    // local sea level figure: constant long-term land motion from tide gauges (c033)
  ["tropical_cyclone"],                                                                  // tropical cyclones only, no extratropical storms
  ["river_flood", "coastal_flood", "wildfire", "extreme_heat", "temperature_rise", "precipitation_change", "drought", "sea_level_rise"],   // ensemble median (all but cyclones, whose future damage scales one STORM run)
  ["river_flood", "coastal_flood", "tropical_cyclone", "wildfire", "extreme_heat"],      // generic damage and disruption curves
  ["temperature_rise", "precipitation_change", "drought", "sea_level_rise"],             // what the chronic scores are; none converted to money
  ["wildfire"],                                                                          // what the score counts; damage summed over regions is far above records (c199)
  ["extreme_heat"],                                                                      // today's days above 35 C can read low against a station (c209)
  ["river_flood", "coastal_flood", "tropical_cyclone", "wildfire"],                      // the asset's own losses only: the PDFs that print damage and downtime (c106)
  "portfolio",                                                                           // hazards not screened: about the whole screening (c106)
  ["extreme_heat"],                                                                      // people's lost time only: no equipment, no power output (c253)
];

function country(a) {
  const typed = a.country && String(a.country).trim();
  const cc = countryCode(typed);
  if (typed && !cc && typed.length > 3) return { name: typed, code: null };
  if (cc) return { name: nameOfCode(cc.toUpperCase()) || typed, code: cc.toUpperCase() };
  return null;
}

// ---------------------------------------------------------------- river depths from the JRC 90 m maps
// The choice of map and the rules are river.js's, which the flood window of the card and the PDFs asks too.
export { jrcPick };

// Gives one asset its river depths: the 90 m map where rules 4 and 5 allow it (f.r and f1.riv_<layer> are replaced for
// every layer, and f.r200 holds each layer's 200-year depth), else Aqueduct's as read. covered: the asset lies in a source tile's box; win: its window, null if the read failed.
function riverMap(f, f1, binding, covered, win) {
  const reading = riverReading(f, binding, covered, win);
  if (reading.map !== "jrc90") return reading;
  f.r200 = {};
  for (const layer of GRIDS.flood.layers) {
    const { depths, rho100, d200 } = reading.layers[layer];
    f.r[layer] = depths;
    f.r200[layer] = d200;
    f1[`riv_${layer}`] = reading.clear.reduce((m, x) => Math.max(m, cellDepth(x, rho100)), 0);
  }
  return { map: "jrc90", flat: reading.flat, ...(reading.left && { left: true }) };
}

// The river flood score of each view gains the notes on its map. A copy of the notes: the coastal score shares the array.
function noteRiver(a) {
  const { riverMap: map, riverReason: reason, riverFlat: flat, riverLeft: left } = a.ctx;
  for (const h of HORIZONS) {
    const lines = (map === "jrc90"
      ? [left ? LEFT_NOTE : null, flat && h.family ? NO_CHANGE_NOTE : null]   // the missing change matters to the futures only
      : [mapNote(reason)]).filter(Boolean);
    const s = a.scores.river_flood[h.id];
    if (s && lines.length) s.notes = [...(s.notes || []), ...lines];
  }
}

// A future river view that reads lower than Today in printed depth, score or printed damage says that the two come from
// different model runs (c039). No figure changes. A new array each time: the river and coastal scores share one.
export function noteBelowToday(a) {
  const by = a.scores.river_flood, t = by?.today, dmg = (s) => r3(100 * (s.impact?.ead ?? 0));
  if (!t) return;
  for (const h of HORIZONS) {
    const s = h.family ? by[h.id] : null;
    if (s && (s.value < t.value || s.score < t.score || dmg(s) < dmg(t))) s.notes = [...(s.notes || []), BELOW_TODAY_NOTE];
  }
}

// The parts of the scenario order note. ORDER_WORDS is fixed: report.js's borrowedNote and the tests of c018, c036 and c162 tell this
// note from borrowed data by it.
const LOWER = "scored lower than under ", SAME_YEAR = " for the same year";
export const ORDER_WORDS = `: ${LOWER}`, ORDER_OVERALL = ", and the overall score is lower too";

// Scenario order (c041). Each view is scored from the figures it reads (some are borrowed), and scenarios are not put in
// order. A hazard that scores lower than under the next lower scenario of the same family for the same year gets one note,
// last in that view's notes; no score changes. The note goes on to say that the overall score is lower too where this hazard
// counts towards it, the overall is lower, and this hazard's score under the lower scenario was the overall there. Reads
// a.overall.
export function noteOrder(a) {
  for (const h of HORIZONS) {
    if (!h.family) continue;
    const ids = Object.keys(SCENARIOS[h.family]);                // in rising order of forcing
    const below = ids[ids.indexOf(h.scenario) - 1];
    if (!below) continue;                                        // the lowest scenario of a family
    const under = `${h.family}${below}_${h.year}`;
    for (const z of HAZARDS) {
      const s = a.scores[z.id]?.[h.id], was = a.scores[z.id]?.[under]?.score;
      if (s?.score == null || was == null || s.score >= was) continue;
      const overallToo = !z.indicator && a.overall[h.id].score < a.overall[under].score && was === a.overall[under].score;
      // ORDER_WORDS is fixed: see where it is defined.
      // A new array, as in noteRiver: the river and coastal scores share one.
      s.notes = [...(s.notes || []), `${z.label}${ORDER_WORDS}${SCENARIOS[h.family][below].label}${SAME_YEAR} (${BANDS[was].label} there)${overallToo ? ORDER_OVERALL : ""}`];
    }
  }
}

// The scenario order notes of a whole list in one line, for the outputs that print no note: the text report, the short summary and the
// portfolio PDF (c178). assets: buildResult(...).full.assets. "" where no asset has the note.
export function orderLine(assets) {
  const located = assets.filter((a) => a.overall);
  const notes = (a) => HAZARDS.flatMap((z) => HORIZONS.flatMap((h) => a.scores[z.id]?.[h.id]?.notes ?? [])).filter((n) => n.includes(ORDER_WORDS));
  const lower = located.filter((a) => notes(a).length), overallToo = lower.filter((a) => notes(a).some((n) => n.endsWith(ORDER_OVERALL)));
  if (!lower.length) return "";
  return [
    `Scenario order: at ${lower.length} of ${located.length} located asset${located.length === 1 ? "" : "s"}, a hazard is ${LOWER}the next lower scenario${SAME_YEAR} in at least one view: ${jumpNames(lower)}.`,
    overallToo.length ? `The overall score is lower too, in at least one view, at: ${jumpNames(overallToo)}.` : "",
    "Scores follow the data and are not put in order. The Notes columns of the Excel and CSV downloads give each hazard and view.",
  ].filter(Boolean).join(" ");
}

// At sea: no climate tile, or no sign of land at the point's 0.25 degree cell: no country, no population figure and no drought
// index (SPEI-12, the layer build_clim.py takes as its mask of land). Null, not 0: a thinly peopled cell stores a population
// of 0, and 0 is a drought index value.
export const atSea = (c) => c.tas_hist == null || (c.country == null && c.popd == null && c.spei_hist == null);

export async function screenPortfolio(list, env, { origin, max = LIMITS.maxAssets, search = true } = {}) {
  const { assets, dropped, unread } = cleanAssets(list, { max });
  if (!assets.length) {
    return { error: { code: "NO_ASSETS", message: "No assets to screen. Give each asset a name and an address, or a latitude and longitude." } };
  }
  const geocoded = await locateAll(assets, { search });
  const reader = new Reader(env, origin, { fingerprint: true });   // the data code: which tile files this answer read (c330)
  assets.forEach((a, i) => { a.i = i + 1; });
  // Nearby assets share tiles: screen them in location order, a few at a time, so the tile cache stays small.
  const order = assets.filter((a) => a.location).sort((p, q) =>
    Math.floor((90 - p.location.latitude) / 2) - Math.floor((90 - q.location.latitude) / 2) || p.location.longitude - q.location.longitude);
  const one = async (a) => {
    const { latitude: lat, longitude: lon } = a.location;
    const covered = reader.jrcAvailable(lat, lon);
    const [c, f, f1, f10, win] = await Promise.all([
      reader.point("clim", lat, lon), reader.floodPoint(lat, lon), reader.floodAround(lat, lon, FLOOD_RINGS.near), reader.floodAround(lat, lon, FLOOD_RINGS.far),
      covered ? reader.jrcCells(lat, lon, JRC_WINDOW).catch(() => null) : null,        // a failed read keeps Aqueduct's map for this asset
    ]);
    if (atSea(c)) { a.problem = "Check the coordinates (swapped, or a minus sign missing?): this point is at sea, or on an island too small for the climate data, so it couldn't be scored."; a.refused_point = { latitude: lat, longitude: lon, precision: a.location.precision }; delete a.location; return; }
    const typed = country(a);
    const gridC = c.country ? COUNTRIES[c.country - 1] : null;
    const code = typed?.code || a.location.country_code || (gridC && gridC[0]) || null;
    a.country_name = typed?.name || (code && nameOfCode(code)) || (gridC && (SHORT[gridC[1]] || gridC[1])) || null;
    a.country_code = code;
    const row = (code && COUNTRIES.find((x) => x[0] === String(code).toUpperCase())) || gridC || [];
    const cls = assetClass(a.type);
    const region = jrcRegion(row[2], row[3]);
    const tcr = tcRegion(code, row[3], { place: gridC?.[1], lat, lon });
    const river = riverMap(f, f1, !!env?.FLOOD_JRC, covered, win);
    a.ctx = { cls, region, vHalf: tcr.v_half, tcRegion: tcr.name, protRiv: c.prot_riv || 0, protCoast: c.prot_coast || 0,
      riverMap: river.map, riverReason: river.reason || null, riverFlat: !!river.flat, riverLeft: !!river.left };
    a.scores = scoreLocation(c, f, f1, f10, a.ctx);
    noteRiver(a);
    noteBelowToday(a);
    a.overall = overall(a.scores);
    noteOrder(a);
    a.risk = riskOf(a);
  };
  for (let k = 0; k < order.length; k += 6) await Promise.all(order.slice(k, k + 6).map(one));
  const data = await reader.dataRead();
  const located = assets.filter((a) => a.location);
  return { assets, located, dropped, unread, geocoded, ...(data ? { data } : {}) };
}

const YEAR_AT = { today: VAR.startYear, "2030": 2030, "2050": 2050, "2100": 2090 };
const HEAT_LABOUR_SHARE = VAR.heatLabourShare;   // lost working time valued at a typical labour share of revenue
const TAIL_HAZARDS = ["river_flood", "coastal_flood", "tropical_cyclone"];   // the hazards with event damage ratios (dr100, dr200)

// Annual damage, disruption and value at risk for each view, and present values for each scenario.
export function riskOf(a) {
  const V = a.value || null, R = a.revenue || null, cls = a.ctx.cls;
  // Money is added only where one currency could fit the value and the revenue (c257): else no annual loss and no present value.
  const added = (V != null || R != null) && !splitAsset(a);
  const per = {};
  for (const h of HORIZONS) {
    let ead = 0, down = 0, net = 0, tail = 0, tailHazard = null, tail200 = 0;
    const by = {};
    for (const id of MONEY_HAZARDS) {
      const im = a.scores[id]?.[h.id]?.impact;
      if (!im) continue;
      ead += im.ead || 0; down += im.downtime_days || 0; net += (im.downtime_days || 0) * (1 - cls.recapture);
      by[id] = { ead_pct: (im.ead || 0) * 100, downtime_days: im.downtime_days || 0, days_affected: im.days_affected || 0 };
      if (TAIL_HAZARDS.includes(id)) {
        by[id].dr100_pct = (im.dr100 || 0) * 100;
        by[id].dr200_pct = (im.dr200 || 0) * 100;
        if ((im.dr100 || 0) > tail) { tail = im.dr100; tailHazard = id; }   // the worst hazard, never a sum
        tail200 = Math.max(tail200, im.dr200 || 0);                        // the same at 1 in 200 (c085)
      }
    }
    const heat = a.scores.extreme_heat?.[h.id]?.impact?.lost_days || 0;
    ead = Math.min(1, ead);
    const ops = Math.min(1, net / 365 + (heat / 250) * HEAT_LABOUR_SHARE);
    const eal = V != null ? V * ead : null, dis = R != null ? R * ops : null;
    per[h.id] = {
      ead_pct: ead * 100, downtime_days: down, heat_lost_days: heat, ops_loss_pct: ops * 100,
      eal, disruption: dis, annual_loss: added ? (eal || 0) + (dis || 0) : null,
      tail_100_pct: tail * 100, tail_100_hazard: tailHazard, tail_100_loss: V != null ? V * tail : null, tail_200_pct: tail200 * 100, by,
    };
  }
  const pv = {};
  for (const f of Object.keys(SCENARIOS)) {
    for (const s of Object.keys(SCENARIOS[f])) {
      const pts = (key) => {
        const o = { [VAR.startYear]: per.today[key] };
        for (const y of YEARS) o[YEAR_AT[y.id]] = per[`${f}${s}_${y.id}`][key];
        return o;
      };
      const flat = (key) => ({ [VAR.startYear]: per.today[key] });   // today's loss held for every year
      const opt = { startYear: VAR.startYear, rate: VAR.discount }, opt0 = { startYear: VAR.startYear, rate: 0 };
      const valued = added;
      // damage can't add up to more than the asset (100% of value), however long the horizon
      const d50 = Math.min(100, presentValue(pts("ead_pct"), 2050, opt)), d100 = Math.min(100, presentValue(pts("ead_pct"), 2100, opt));
      const o50 = presentValue(pts("ops_loss_pct"), 2050, opt), o100 = presentValue(pts("ops_loss_pct"), 2100, opt);
      // the climate change part: the total less today's loss held flat over the same years (it can be negative)
      const b50 = Math.min(100, presentValue(flat("ead_pct"), 2050, opt)), b100 = Math.min(100, presentValue(flat("ead_pct"), 2100, opt));
      const ob50 = presentValue(flat("ops_loss_pct"), 2050, opt), ob100 = presentValue(flat("ops_loss_pct"), 2100, opt);
      // the same sums with no discounting
      const u50 = Math.min(100, presentValue(pts("ead_pct"), 2050, opt0)), u100 = Math.min(100, presentValue(pts("ead_pct"), 2100, opt0));
      const uo50 = presentValue(pts("ops_loss_pct"), 2050, opt0), uo100 = presentValue(pts("ops_loss_pct"), 2100, opt0);
      pv[`${f}${s}`] = {
        damage_pct_2050: d50, damage_pct_2100: d100, ops_years_2050: o50 / 100, ops_years_2100: o100 / 100,
        value_2050: valued ? (V || 0) * d50 / 100 + (R || 0) * o50 / 100 : null,
        value_2100: valued ? (V || 0) * d100 / 100 + (R || 0) * o100 / 100 : null,
        climate_pct_2050: d50 - b50, climate_pct_2100: d100 - b100,
        climate_value_2050: valued ? (V || 0) * (d50 - b50) / 100 + (R || 0) * (o50 - ob50) / 100 : null,
        climate_value_2100: valued ? (V || 0) * (d100 - b100) / 100 + (R || 0) * (o100 - ob100) / 100 : null,
        undiscounted_pct_2050: u50, undiscounted_pct_2100: u100,
        undiscounted_value_2050: valued ? (V || 0) * u50 / 100 + (R || 0) * uo50 / 100 : null,
        undiscounted_value_2100: valued ? (V || 0) * u100 / 100 + (R || 0) * uo100 / 100 : null,
      };
    }
  }
  return { per, pv };
}

export function summarise(assets) {
  const located = assets.filter((a) => a.location);
  const totalValue = located.reduce((s, a) => s + (a.value || 0), 0);
  const by = {};
  for (const h of HORIZONS) {
    const counts = [0, 0, 0, 0, 0, 0];
    let highValue = 0;
    for (const a of located) {
      const s = a.overall[h.id].score;
      if (s) counts[s]++;
      if (s >= 4 && a.value) highValue += a.value;
    }
    const hz = HAZARDS.map((z) => ({
      id: z.id,
      high: located.filter((a) => (a.scores[z.id][h.id]?.score || 0) >= 4).length,
      medium: located.filter((a) => a.scores[z.id][h.id]?.score === 3).length,
    })).filter((x) => x.high || x.medium).sort((x, y) => y.high - x.high || y.medium - x.medium);
    const eal = located.reduce((t, a) => t + (a.risk.per[h.id].eal || 0), 0);
    const loss = located.reduce((t, a) => t + (a.risk.per[h.id].annual_loss || 0), 0);
    const valued = located.filter((a) => a.value);
    // the one asset with the largest 1-in-100 event damage; never summed across assets (null if no valued asset has one)
    let tailLargest = null;
    for (const a of valued) {
      const k = a.risk.per[h.id];
      if (k.tail_100_loss > 0 && (!tailLargest || k.tail_100_loss > tailLargest.loss)) tailLargest = { name: a.name, loss: k.tail_100_loss, pct: k.tail_100_pct, hazard: k.tail_100_hazard };
    }
    by[h.id] = {
      // three, and one more for each indicator: the card leaves the indicators out of this list and shows three (c243)
      counts, high_or_above: counts[4] + counts[5], top_hazards: hz.slice(0, 3 + HAZARDS.filter((z) => z.indicator).length), high_value_share: totalValue ? Math.round((100 * highValue) / totalValue) : null,
      eal: valued.length ? eal : null, annual_loss: located.some((a) => a.risk.per[h.id].annual_loss != null) ? loss : null,
      ead_pct_of_value: totalValue ? (100 * eal) / totalValue : null,
      mean_ead_pct: located.length ? located.reduce((t, a) => t + a.risk.per[h.id].ead_pct, 0) / located.length : null,
      downtime_days: located.reduce((t, a) => t + a.risk.per[h.id].downtime_days, 0),
      heat_lost_days: located.reduce((t, a) => t + a.risk.per[h.id].heat_lost_days, 0),
      tail_largest: tailLargest,
    };
  }
  const pv = {};
  for (const f of Object.keys(SCENARIOS)) for (const s of Object.keys(SCENARIOS[f])) {
    const k = `${f}${s}`;
    const sum = (key) => (located.some((a) => a.risk.pv[k][key] != null) ? located.reduce((t, a) => t + (a.risk.pv[k][key] || 0), 0) : null);
    pv[k] = { value_2050: sum("value_2050"), value_2100: sum("value_2100"),
      climate_value_2050: sum("climate_value_2050"), climate_value_2100: sum("climate_value_2100"),
      undiscounted_value_2050: sum("undiscounted_value_2050"), undiscounted_value_2100: sum("undiscounted_value_2100"),
      pct_2050: totalValue ? (100 * located.reduce((t, a) => t + (a.value || 0) * a.risk.pv[k].damage_pct_2050 / 100, 0)) / totalValue : null,
      pct_2100: totalValue ? (100 * located.reduce((t, a) => t + (a.value || 0) * a.risk.pv[k].damage_pct_2100 / 100, 0)) / totalValue : null };
  }
  const summary = { assets: assets.length, located: located.length, by_horizon: by, total_value: totalValue || null,
    total_revenue: located.reduce((t, a) => t + (a.revenue || 0), 0) || null, pv };
  // More than one currency among the located assets (c257): no total that adds a revenue is given. The figures that rest on
  // the values alone (total value, share at High or above, damage, largest event loss, present value of damage as a share of
  // value) stay only where every value has a mark and one currency fits them all (c265). Counts, percentages that are not
  // weighted by value, and each asset's own figures stay.
  const mixed = mixedCurrencies(located);
  if (mixed) {
    const fit = valuesFit(located);
    for (const b of Object.values(by)) Object.assign(b, { annual_loss: null }, fit ? {} : { high_value_share: null, eal: null, ead_pct_of_value: null, tail_largest: null });
    for (const p of Object.values(pv)) for (const key of Object.keys(p)) if (!(fit && key.startsWith("pct_"))) p[key] = null;
    Object.assign(summary, { total_revenue: null, mixed }, fit ? {} : { total_value: null });
  }
  return summary;
}

// Keeps the full result small (it goes to the card in the tool result's _meta): numbers to 4 significant figures,
// zero impact fields left out (damage is always kept), hazards with no damage or downtime left out of risk.by.
const sig = (v) => (typeof v !== "number" || !Number.isFinite(v) || Number.isInteger(v) ? v : Math.abs(v) >= 1000 ? Math.round(v) : Number(v.toPrecision(4)));
function slim(o) {
  if (Array.isArray(o)) return o.map(slim);
  if (!o || typeof o !== "object") return sig(o);
  const out = {};
  for (const [k, v] of Object.entries(o)) out[k] = slim(v);
  return out;
}
function slimScores(scores) {
  const out = {};
  for (const [id, byH] of Object.entries(scores)) {
    out[id] = {};
    for (const [h, s] of Object.entries(byH)) {
      if (!s) { out[id][h] = s; continue; }
      const t = { ...s };
      if (t.impact) {
        const m = {};
        for (const [k, v] of Object.entries(t.impact)) {
          if (k === "dr100" || k === "dr200" || k === "protection") continue;
          if (k === "ead" || (v != null && v !== 0 && !(k === "ead_unprotected" && v === t.impact.ead))) m[k] = v;
        }
        t.impact = m;
      }
      out[id][h] = slim(t);
    }
  }
  return out;
}
function slimRisk(risk) {
  const per = {};
  for (const [h, k] of Object.entries(risk.per)) {
    const by = {};
    for (const [id, b] of Object.entries(k.by)) if (b.ead_pct || b.downtime_days) by[id] = slim({ ead_pct: b.ead_pct, downtime_days: b.downtime_days, ...(b.dr100_pct != null && { dr100_pct: b.dr100_pct }), ...(b.dr200_pct != null && { dr200_pct: b.dr200_pct }) });
    per[h] = slim({ ...k, by });
  }
  return { per, pv: slim(risk.pv) };
}

// The full result (card and exports) and the short version the model reads.
const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);
const r3 = (v) => (v == null ? null : Math.round(v * 1000) / 1000);
const money = (v) => (v == null ? null : Math.round(v));

export function buildResult(run, today) {
  const { assets, dropped, geocoded } = run;
  const summary = summarise(assets);
  const full = {
    kind: "climate_risk",
    version: APP.version,
    build: BUILD,   // the changes listed since that release (c077, changes.js)
    ...(run.data ? { data: run.data } : {}),   // the tile files read: { code, files } (c330, grids.js)
    checked_on: today,
    horizons: HORIZONS,
    families: FAMILIES,
    scenarios: SCENARIOS,
    years: YEARS,
    bands: BANDS.slice(1),
    hazards: HAZARDS,
    money_hazards: MONEY_HAZARDS,
    classes: CLASS_LIST,
    var: VAR,
    summary: slim(summary),
    dropped,
    ...(run.unread ? { unread: run.unread } : {}),     // value and revenue figures not read (c214), only when there are some
    geocoded,
    assets: assets.map((a) => ({
      i: a.i, ref: a.ref, name: a.name, address: a.address, city: a.city, type: a.type, value: a.value, revenue: a.revenue ?? null,
      // the currency read for each figure (c257), so that a download screens the same currencies again
      ...(a.value_currency ? { value_currency: a.value_currency } : {}), ...(a.revenue_currency ? { revenue_currency: a.revenue_currency } : {}),
      location: a.location || null, country: a.country_name || a.country || null, country_code: a.country_code || null,
      problem: a.problem || null, ...(a.refused_point ? { refused_point: a.refused_point } : {}),
      overall: a.overall || null, scores: a.scores ? slimScores(a.scores) : null, risk: a.risk ? slimRisk(a.risk) : null,
      class: a.ctx ? { key: a.ctx.cls.key, label: a.ctx.cls.label, hazus: a.ctx.cls.hazus, recapture: a.ctx.cls.recapture } : null,
      region: a.ctx ? { flood_curve: CONTINENT_LABEL[a.ctx.region], wind_region: a.ctx.tcRegion, v_half: a.ctx.vHalf,
        river_protection: a.ctx.protRiv || 0, coastal_protection: a.ctx.protCoast || 0,
        river_map: RIVER_MAP[a.ctx.riverMap], ...(a.ctx.riverReason ? { river_map_reason: a.ctx.riverReason } : {}) } : null,
    })),
    method: METHOD,
    attribution: ATTRIBUTION,
    links: { quote: LINKS.quote, fra: LINKS.fra, climate: LINKS.climate, home: LINKS.home },
    next_steps: [
      { kind: "quote", label: "Ask about a site-specific assessment", url: LINKS.quote },
      { kind: "guide", label: "Flood risk assessments", url: LINKS.fra },
      { kind: "link", label: "Climate change allowances", url: LINKS.climate },
    ],
  };
  const key = KEY_HORIZONS;
  const compact = {
    kind: "climate_risk", checked_on: today,
    summary: {
      assets: summary.assets, located: summary.located, total_value: summary.total_value,
      overall_counts: Object.fromEntries(key.map((k) => [k, Object.fromEntries(BANDS.slice(1).map((b) => [b.label, summary.by_horizon[k].counts[b.score]]))])),
      expected_annual_damage: Object.fromEntries(key.map((k) => [k, { value: money(summary.by_horizon[k].eal), pct_of_value: r3(summary.by_horizon[k].ead_pct_of_value) }])),
      present_value_of_losses: Object.fromEntries(["ssp245", "ssp585", "rcp45", "rcp85"].map((k) => [k, { to_2050: money(summary.pv[k].value_2050), to_2100: money(summary.pv[k].value_2100),
        climate_change_to_2050: money(summary.pv[k].climate_value_2050), climate_change_to_2100: money(summary.pv[k].climate_value_2100) }])),
    },
    assets: full.assets.map((a) => a.overall ? {
      name: a.name, country: a.country, type: a.class.label, lat: a.location.latitude, lon: a.location.longitude, precision: a.location.precision,
      overall: Object.fromEntries(key.map((k) => [k, BANDS[a.overall[k].score]?.label || null])),
      high_hazards_2050_ssp585: HAZARDS.filter((z) => !z.indicator && (a.scores[z.id]["ssp585_2050"]?.score || 0) >= 4).map((z) => z.label),
      expected_annual_damage_pct: Object.fromEntries(key.map((k) => [k, r3(a.risk.per[k].ead_pct)])),
      downtime_days_a_year: Object.fromEntries(key.map((k) => [k, r1(a.risk.per[k].downtime_days)])),
      heat_working_days_lost: Object.fromEntries(key.map((k) => [k, r1(a.risk.per[k].heat_lost_days)])),
      annual_loss: a.value || a.revenue ? Object.fromEntries(key.map((k) => [k, money(a.risk.per[k].annual_loss)])) : undefined,
    } : { name: a.name, not_located: a.problem }),
    note: "Indicative screening. The card shows every hazard, scenario family (SSP or RCP), scenario and horizon, impacts and value at risk, a map, and CSV, Excel and PDF downloads. Temperature rise and sea level rise are shown in the card but not counted in the overall score or in high_hazards_2050_ssp585." +
      (summary.mixed ? ` ${mixedNote(summary.mixed, summary.total_value != null, full.assets.filter((a) => a.location))}` : ""),
  };
  return { full, compact, text: modelText(full) };
}

function modelText(r) {
  const s = r.summary;
  const L = (k) => BANDS[k].label;
  const fmt = (v) => (v == null ? null : Math.round(v).toLocaleString("en-GB"));
  const lines = [`Screened ${s.assets} asset${s.assets === 1 ? "" : "s"} for physical climate risk (${s.located} located).`];
  if (r.unread) lines.push(unreadNote(r.unread));
  if (s.mixed) lines.push(mixedNote(s.mixed, s.total_value != null, r.assets.filter((a) => a.location)));
  if (s.located > 0) for (const k of KEY_HORIZONS) {   // with nothing located there is no count to print (c174)
    const h = r.horizons.find((x) => x.id === k);
    const c = s.by_horizon[k].counts;
    let line = `${h.label}: ` + [5, 4, 3, 2, 1].filter((b) => c[b]).map((b) => `${c[b]} ${L(b)}`).join(", ") + ".";
    if (s.by_horizon[k].eal != null) line += ` Expected annual damage ${fmt(s.by_horizon[k].eal)} (${s.by_horizon[k].ead_pct_of_value.toFixed(2)}% of value).`;
    lines.push(line);
  }
  if (s.pv.ssp585.value_2050 != null) {
    const pvText = (k) => `${fmt(s.pv[k].value_2050)} (of which climate change ${fmt(s.pv[k].climate_value_2050)})`;
    lines.push(`Present value of expected losses to 2050, discounted at the ${VAR.discountText}: ${pvText("ssp245")} under SSP2-4.5, ${pvText("ssp585")} under SSP5-8.5.`);
  }
  const worst = r.assets.filter((a) => a.overall).sort((a, b) => b.overall["ssp585_2050"].score - a.overall["ssp585_2050"].score || b.risk.per.ssp585_2050.ead_pct - a.risk.per.ssp585_2050.ead_pct).slice(0, 5);
  if (worst.length) {
    lines.push("Highest in 2050 under SSP5-8.5: " + worst.map((a) => `${a.name} (${L(a.overall["ssp585_2050"].score)}: ${a.overall["ssp585_2050"].drivers.map((d) => HAZARDS.find((z) => z.id === d).short).join(", ") || "no counted hazard above Low"}; expected damage ${a.risk.per.ssp585_2050.ead_pct.toFixed(2)}% of value a year, ${Math.round(a.risk.per.ssp585_2050.downtime_days * 10) / 10} downtime days, ${Math.round(a.risk.per.ssp585_2050.heat_lost_days * 10) / 10} working days lost to heat)`).join("; ") + ".");
    lines.push(DOWNTIME_NOTE);
  }
  const order = orderLine(r.assets);
  if (order) lines.push(order);
  const jump = jumpLine(r.assets);
  if (jump) lines.push(jump);
  const centre = centreNote(r.assets);
  if (centre) lines.push(centre);
  const street = streetNote(r.assets);
  if (street) lines.push(street);
  const bad = r.assets.filter((a) => a.problem);
  if (bad.length) lines.push(`Not located: ${bad.map((a) => `${a.name} (${problemText(a)})`).join("; ")}.`);
  lines.push(`This is an indicative, desk-based screening at single points. ${BASIS_NOTE} The result card shows each hazard's score, impacts and value at risk for SSP and RCP scenarios to 2100, a map, and CSV, Excel and PDF downloads.`);
  return lines.join("\n");
}
