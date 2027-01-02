// Air & Flood Consultants: Climate Risk Screener (physical climate risk for a portfolio of assets)
// Everything you are likely to want to change lives in this file.

export const APP = {
  name: "afc-climate-risk",
  title: "Climate Risk Screener by Air & Flood Consultants",
  version: "2.0.0",
};

export const SITE = "https://www.airandfloodconsultants.co.uk";

// UTM tags let you see ChatGPT referrals in your website analytics.
const UTM = "utm_source=chatgpt&utm_medium=plugin&utm_campaign=climate-risk";
const tag = (url, content) => `${url}${url.includes("?") ? "&" : "?"}${UTM}&utm_content=${content}`;

export const LINKS = {
  home: tag(SITE, "home"),
  quote: tag(`${SITE}/get-a-quote`, "get-a-quote"),
  // AFC has no physical climate risk page yet (3 Dec 2026). These are the closest live pages; when a
  // climate risk page exists, point `climate` at it.
  fra: tag(`${SITE}/floodrisk`, "flood-risk-assessment"),
  climate: tag(`${SITE}/climate-change-allowances-flood-risk-assessment`, "climate-change-allowances"),
  services: tag(`${SITE}/services`, "services"),
  pdfFooter: tag(SITE, "pdf-footer"),
  exportFooter: tag(SITE, "export"),
};

// Links in the text report that MCP clients other than ChatGPT read (Claude, Codex, Cursor, VS Code...).
const UTM_MCP = "utm_source=mcp&utm_medium=connector&utm_campaign=climate-risk-mcp";
const tagMcp = (url, content) => `${url}${url.includes("?") ? "&" : "?"}${UTM_MCP}&utm_content=${content}`;
export const MCP_LINKS = {
  home: tagMcp(SITE, "home"),
  quote: tagMcp(`${SITE}/get-a-quote`, "get-a-quote"),
  fra: tagMcp(`${SITE}/floodrisk`, "flood-risk-assessment"),
  climate: tagMcp(`${SITE}/climate-change-allowances-flood-risk-assessment`, "climate-change-allowances"),
};

// The open-source repository (code, method, data licences, issues).
export const REPO = "https://github.com/air-and-flood-consultants/climate-risk-mcp";

export const CONTACT_EMAIL = "info@airandfloodconsultants.co.uk";

// Identifies this app to the public services it calls (Nominatim requires a User-Agent that names the app).
// Set NOMINATIM_USER_AGENT (a Worker var or an environment variable) to your own app name and contact if you run
// your own copy; Nominatim's 1 request a second limit applies to everyone who shares a User-Agent.
// Set NOMINATIM_URL to the full search address of another Nominatim server ("https://<host>/search") to use it instead of
// the public one. Any other value, such as "off", switches the address search off. No request from a user can change it.
export const DEFAULT_USER_AGENT = `climate-risk-mcp/2.0 (+${REPO})`;
export const DEFAULT_SEARCH_URL = "https://nominatim.openstreetmap.org/search";
export const RUNTIME = { userAgent: DEFAULT_USER_AGENT, searchUrl: DEFAULT_SEARCH_URL };

// The address searched for a NOMINATIM_URL value, spaces trimmed; null: no address search. A value that is not usable
// never falls back to the public service, as whoever sets one may be leaving that service (c344).
function searchUrlFor(value) {
  if (!value) return DEFAULT_SEARCH_URL;
  let u;
  try { u = new URL(value); } catch { return null; }
  const sameMachine = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  if (u.protocol !== "https:" && !(u.protocol === "http:" && sameMachine)) return null;
  const path = u.pathname.replace(/\/+$/, "");
  if (u.username || u.password || /[?#]/.test(value) || !path.endsWith("/search")) return null;
  return u.origin + path;
}
let searchSetting = "";   // the last value read, so that the log says once that a value is not usable

export function configure(env = {}) {
  const ua = String(env.NOMINATIM_USER_AGENT || "").trim();
  RUNTIME.userAgent = ua || DEFAULT_USER_AGENT;
  const search = String(env.NOMINATIM_URL || "").trim();
  RUNTIME.searchUrl = searchUrlFor(search);
  if (!RUNTIME.searchUrl && search !== searchSetting) console.warn("NOMINATIM_URL is not a usable search address: address search is off");
  searchSetting = search;
}

// Limits per screening.
export const LIMITS = {
  maxAssets: 250, // rows screened in one go (card upload)
  maxAssetsTool: 60, // rows the model may pass in a tool call
  maxGeocode: 25, // addresses (not searches: up to three each, or four where a state is given) looked up per screening (Nominatim allows 1 a second); the rest need coordinates
  geocodeCacheSeconds: 86400, // lookups cached on Cloudflare for 24 hours, no longer
  zipMapAssets: 12, // assets that get maps and per-hazard PDFs in the ZIP export (the most exposed, when there are more); AFC's choice (c005)
};

// Exports (CSV, Excel, PDF) stay at their private link for this long. Nothing else is kept.
export const EXPORT_TTL_SECONDS = 24 * 3600;

// Time horizons and scenarios. "today" is the baseline of each dataset. Two families: SSP (CMIP6, World Bank CCKP)
// and RCP (CMIP5, IPCC AR6 Atlas). Each family has three scenarios and three horizons; "2100" is the 2080-2099 mean.
export const SCENARIOS = {
  ssp: {
    "126": { label: "SSP1-2.6", plain: "low emissions", pair: "26" },
    "245": { label: "SSP2-4.5", plain: "intermediate emissions", pair: "45" },
    "585": { label: "SSP5-8.5", plain: "very high emissions", pair: "85" },
  },
  rcp: {
    "26": { label: "RCP2.6", plain: "low emissions", pair: "126" },
    "45": { label: "RCP4.5", plain: "intermediate emissions", pair: "245" },
    "85": { label: "RCP8.5", plain: "very high emissions", pair: "585" },
  },
};
export const FAMILIES = { ssp: "SSP (CMIP6)", rcp: "RCP (CMIP5)" };
export const YEARS = [
  { id: "2030", label: "2030", window: "2020-2039" },
  { id: "2050", label: "2050", window: "2040-2059" },
  { id: "2100", label: "2100", window: "2080-2099" },
];
export const HORIZONS = [{ id: "today", label: "Today", short: "Today", family: null, scenario: null, year: null }];
for (const f of Object.keys(SCENARIOS)) {
  for (const [s, sc] of Object.entries(SCENARIOS[f])) {
    for (const y of YEARS) HORIZONS.push({ id: `${f}${s}_${y.id}`, label: `${y.label}, ${sc.label}`, short: `${y.label} ${sc.label}`, family: f, scenario: s, year: y.id });
  }
}
export const HORIZON = Object.fromEntries(HORIZONS.map((h) => [h.id, h]));
// The views the model reads (the card shows all of them).
export const KEY_HORIZONS = ["today", "ssp245_2050", "ssp585_2050", "ssp585_2100"];

// Global warming from 1995-2014 (IPCC AR6 WG1 Table 4.5, central estimates for 2021-2040, 2041-2060 and 2081-2100).
// Used only to scale the one future run some datasets have (STORM cyclone winds: high emissions, mid-century). RCPs
// use the SSP with the same nominal forcing in 2100.
export const WARMING = {
  "126": { "2030": 0.6, "2050": 0.9, "2100": 0.9 },
  "245": { "2030": 0.7, "2050": 1.1, "2100": 1.8 },
  "585": { "2030": 0.8, "2050": 1.5, "2100": 3.5 },
};

// Value at risk: present value of expected annual losses from 2026, discounted on the HM Treasury Green Book declining
// schedule: [last year of the band, forward rate for every year in it]. Source: HM Treasury, Green Book Discount Rate
// Review: HM Treasury response, Box 1.A (updated 28 October 2026), Crown copyright, Open Government Licence v3.0,
// https://www.gov.uk/government/publications/green-book-discount-rate-review-2026/green-book-discount-rate-review-hm-treasury-response
// (3.00% for years 1 to 30, 2.50% for years 31 to 75, 2.25% for years 76 to 125; the 2100 horizon is year 74). The factors
// match Annex A (Discount factors) of HM Treasury (2026), Green Book supplementary guidance: discounting, ISBN 978-1-918417-98-2,
// Open Government Licence v3.0, to the 4 places it prints. The rate is a real rate (paragraph 3.12): values stay in today's money.
// Heat lowers labour productivity, not every part of output: lost working time is valued at this share of revenue.
export const VAR = {
  startYear: 2026,
  discount: [[30, 0.03], [75, 0.025], [125, 0.0225]],
  discountText: "HM Treasury Green Book declining rate (3% a year for years 1 to 30, 2.5% for years 31 to 75)",
  horizons: [2050, 2100], heatLabourShare: 0.4,
};

// The five-band scale used for every hazard and for the overall score.
export const BANDS = [
  null,
  { score: 1, label: "Very low", colour: "#1A9850", ink: "#ffffff" },
  { score: 2, label: "Low", colour: "#91CF60", ink: "#10301a" },
  { score: 3, label: "Medium", colour: "#FEE08B", ink: "#3a2c00" },
  { score: 4, label: "High", colour: "#FC8D59", ink: "#3a1300" },
  { score: 5, label: "Very high", colour: "#D73027", ink: "#ffffff" },
];

// A text in tagged parts (c166): the whole text for the card, the portfolio files and the public pages, and for a hazard
// PDF only the parts that bear on its hazard. A part is { text, hazards }, or { head, items: [{ text, hazards }], tail }
// whose items are joined with "; "; `hazards` is "all" or a list of hazard ids. A part goes to the hazards whose scores,
// figures or flags it describes. With no hazard every part and item is kept; a part with no items left is dropped; the
// parts are joined with one space.
export function partsText(parts, hazard) {
  const keep = (p) => hazard == null || p.hazards === "all" || p.hazards.includes(hazard);
  return parts.map((p) => {
    if (!p.items) return keep(p) ? p.text : null;
    const items = p.items.filter(keep);
    return items.length ? p.head + items.map((i) => i.text).join("; ") + p.tail : null;
  }).filter((t) => t != null).join(" ");
}

// The data credits. A hazard PDF carries the credits of the data behind its own figures and maps (DATA-LICENCES.md), so
// a new credit is tagged with every hazard that uses the data.
export const ATTRIBUTION_PARTS = [
  { text: "Flood depths: WRI Aqueduct Floods Hazard Maps v2 (Ward et al. 2020), CC BY 4.0.", hazards: ["river_flood", "coastal_flood", "sea_level_rise"] },
  { text: "River flood depths today, where the 90 m map is used: Baugh et al. (2024), JRC, Copernicus Emergency Management Service, CC BY 4.0, modified.", hazards: ["river_flood"] },
  { text: "Flood protection: FLOPROS (Scussolini et al. 2016), CC BY 3.0.", hazards: ["river_flood", "coastal_flood"] },
  { text: "Climate indicators: World Bank Climate Change Knowledge Portal, CMIP6 0.25 degree ensemble (CC BY 4.0), and the IPCC AR6 Interactive Atlas CMIP5 dataset (Iturbide et al. 2022), CC BY 4.0.", hazards: ["wildfire", "extreme_heat", "temperature_rise", "precipitation_change", "drought"] },
  { text: "Tropical cyclones: NOAA NCEI IBTrACS v04r01 (Knapp et al. 2010), public domain; STORM wind speed return periods (Bloemendaal et al. 2020, 2022), CC0.", hazards: ["tropical_cyclone"] },
  { text: "Wildfire: GFED5 burned area (Chen et al. 2023), CC BY 4.0; fire weather days from Quilcaille et al. (2023), CC BY 4.0; population density from GPW v4 rev 11 (CIESIN) via World Bank CCKP, CC BY 4.0.", hazards: ["wildfire"] },
  { text: "Sea level: IPCC AR6 sea level projections (Fox-Kemper et al. 2021, doi:10.1017/9781009157896.011; Garner et al. 2021, doi:10.5281/zenodo.5914709; Kopp et al. 2023, doi:10.5194/gmd-16-7461-2023), via the NASA Sea Level Projection Tool and World Bank CCKP, CC BY 4.0.", hazards: ["sea_level_rise"] },
  { head: "Damage and disruption: ", tail: ".", items: [
    { text: "JRC global flood depth-damage functions (Huizinga et al. 2017, European Commission, CC BY 4.0, rescaled by AFC)", hazards: ["river_flood", "coastal_flood"] },
    { text: "FEMA Hazus flood and hurricane technical manuals", hazards: ["river_flood", "coastal_flood", "tropical_cyclone", "wildfire"] },
    { text: "Emanuel (2011) and Eberenz et al. (2021) wind impact functions (CC BY 4.0)", hazards: ["tropical_cyclone"] },
    { text: "Foster et al. (2021) work capacity function (CC BY 4.0)", hazards: ["extreme_heat"] },
  ] },
  { text: "Address search © OpenStreetMap contributors (ODbL), via Nominatim.", hazards: "all" },
  { text: "Country boundaries: Natural Earth (public domain).", hazards: "all" },
];
export const ATTRIBUTION = partsText(ATTRIBUTION_PARTS);
export const attributionFor = (hazard) => partsText(ATTRIBUTION_PARTS, hazard);

// The map in the result card.
export const MAP = {
  appName: "afc-climate-risk-map",
  eyebrow: "Physical climate risk screening",
  attribution: "Risk scores © AFC from WRI, World Bank CCKP, NOAA IBTrACS, GFED5",
};

export const REPORT = {
  title: "Physical climate risk screening",
  subject: "Indicative physical climate risk screening of a portfolio of assets: acute and chronic hazards, damage, disruption and value at risk, today and in 2030, 2050 and 2100 under SSP and RCP scenarios",
  creator: "Climate Risk Screener by Air & Flood Consultants",
  filePrefix: "AFC-climate-risk-screening",
};
