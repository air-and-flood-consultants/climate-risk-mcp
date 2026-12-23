// The Climate Risk Screener's tool definition, card and handler.
import { APP, MAP, LIMITS, HORIZONS, BANDS, LINKS, MCP_LINKS, SCENARIOS, FAMILIES, YEARS, VAR } from "./config.js";
import { HAZARDS } from "./hazards.js";
import { createMcpHandler, createMcpServer } from "./mcp-core.js";
import { screenPortfolio, buildResult } from "./screen.js";
import { reportText, noAssetsText } from "./text.js";
import { makeFiles } from "./files.js";
import APP_HTML from "./app.generated.js";

export const MAPLIBRE_VERSION = "5.24.1";
export const CARD_URI = "ui://widget/climate-risk-v2b.html";

// links: the card's own links (ChatGPT's UTM tags by default; the standalone report passes the MCP ones).
export function appHtml(origin, links = null) {
  const cfg = {
    origin, maplibre: MAPLIBRE_VERSION, appName: MAP.appName, version: APP.version, eyebrow: MAP.eyebrow,
    mapAttribution: MAP.attribution, maxAssets: LIMITS.maxAssets, maxGeocode: LIMITS.maxGeocode,
    horizons: HORIZONS, families: FAMILIES, scenarios: SCENARIOS, years: YEARS, var: VAR, bands: BANDS.slice(1),
    hazards: HAZARDS.map(({ id, label, short, type, indicator }) => ({ id, label, short, type, indicator })),
    links: links || { quote: LINKS.quote, fra: LINKS.fra, home: LINKS.home }, template: `${origin}/template.csv`,
  };
  return APP_HTML.replace("__CONFIG__", () => JSON.stringify(cfg).replace(/</g, "\\u003c"));
}

// The result card as a page of its own, with the result built in: the interactive report for clients that show no
// card (Claude Code, Codex, Cursor, the stdio build) and the demo on the website. The card itself is unchanged: a
// small script in the head plays the host's part (as window.openai would in ChatGPT), so the card finds the result
// at start-up. origin: where the map library, the downloads and "New screening" are served from.
export function reportPage(full, origin, { title = "Physical climate risk screening report", index = false } = {}) {
  const L = { quote: MCP_LINKS.quote, guide: MCP_LINKS.fra, link: MCP_LINKS.climate };
  const tagged = { ...full, links: { quote: MCP_LINKS.quote, fra: MCP_LINKS.fra, climate: MCP_LINKS.climate, home: MCP_LINKS.home },
    next_steps: (full.next_steps || []).map((n) => ({ ...n, url: L[n.kind] || n.url })) };
  const data = JSON.stringify(tagged).replace(/</g, "\\u003c");
  const shim = `<meta name="robots" content="${index ? "index, follow" : "noindex, nofollow"}">\n<script>\n` +
    `window.openai = { toolOutput: { kind: "climate_risk" }, toolResponseMetadata: { full: ${data} }, displayMode: "inline",\n` +
    `  requestDisplayMode: function (o) { return Promise.resolve({ mode: (o && o.mode) || "inline" }); } };\n</script>\n`;
  const html = appHtml(origin, { quote: MCP_LINKS.quote, fra: MCP_LINKS.fra, home: MCP_LINKS.home });
  return html
    .replace(/<title>[^<]*<\/title>/, () => `<title>${title.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]))} | Air &amp; Flood Consultants</title>`)
    .replace("</head>", () => `${shim}</head>`);
}

const today = () => new Date().toISOString().slice(0, 10);

// ChatGPT sends openai/* keys in every call's _meta and shows the result card, so its model gets the short summary
// (as reviewed for the ChatGPT plugin). Every other client (Claude Code, Codex, Cursor, VS Code, the stdio build)
// gets the full Markdown report and the Excel, PDF and CSV files. TEXT_REPORT=full or short overrides this.
export function wantsShortText(ctx, env) {
  const forced = String(env?.TEXT_REPORT || "").trim().toLowerCase();
  if (forced === "full") return false;
  if (forced === "short") return true;
  return !!ctx?.card && Object.keys(ctx?.meta || {}).some((k) => k.startsWith("openai/"));
}

async function run(args, env, origin, ctx = {}) {
  const short = wantsShortText(ctx, env);
  const list = Array.isArray(args.assets) ? args.assets : [];
  if (!list.length) {
    return {
      text: short
        ? "The result card is open and ready for the user's asset list: they can drop a CSV or Excel file into it, or paste rows. " +
          "Ask them to upload the file in the card (or paste up to 60 assets here, each with a name and an address or latitude and longitude). Don't invent any assets."
        : noAssetsText({ card: !!ctx.card }),
      structured: { kind: "climate_risk", mode: "upload" },
      meta: { mode: "upload" },
    };
  }
  if (list.length > LIMITS.maxAssetsTool) {
    return { error: { code: "TOO_MANY", message: short
      ? `That's ${list.length} assets. Up to ${LIMITS.maxAssetsTool} can be passed in the chat; for longer lists (up to ${LIMITS.maxAssets}), the user can upload the CSV or Excel file in the result card. Call the tool with no assets to open it.`
      : `That's ${list.length} assets. Up to ${LIMITS.maxAssetsTool} can be passed in one call: split the list and call the tool once for each batch of ${LIMITS.maxAssetsTool} (or fewer).` } };
  }
  const r = await screenPortfolio(list, env, { origin, max: LIMITS.maxAssetsTool });
  if (r.error) return { error: r.error };
  const out = buildResult(r, today());
  if (short) return { text: out.text, structured: out.compact, meta: { full: out.full } };
  let made = { files: null, note: "" };
  // The interactive report loads the map library and the downloads from the Worker it came from; the stdio build
  // points it at the hosted endpoint (REPORT_ORIGIN).
  const html = reportPage(out.full, String(env?.REPORT_ORIGIN || origin).replace(/\/+$/, ""));
  try { made = await makeFiles(out.full, env, origin, { html }); } catch (e) {
    console.error("files failed", e?.stack || e);
    made = { files: null, note: "The Excel, PDF and CSV files could not be made this time; the report above has the results." };
  }
  return { text: reportText(out.full, { files: made.files, filesNote: made.note }), structured: out.compact, meta: ctx.card ? { full: out.full } : {} };
}

const INSTRUCTIONS =
  "Screens a list of assets (buildings, sites, facilities) anywhere in the world for physical climate risk, the kind of screening used for TCFD and ISSB (IFRS S2) disclosures: " +
  "acute hazards (river and coastal flooding, tropical cyclones, wildfire, extreme heat) and chronic hazards (temperature rise, changing rainfall, drying and drought, sea level rise), " +
  "today and in 2030, 2050 and 2100 under SSP1-2.6, SSP2-4.5 and SSP5-8.5 (CMIP6) or RCP2.6, RCP4.5 and RCP8.5 (CMIP5), each scored 1 (Very low) to 5 (Very high) from named open scientific datasets, " +
  "with expected annual damage (% of value), downtime days, days affected, working days lost to heat and value at risk from published damage and disruption curves. ";

// The local stdio build and other text-only hosts: no card, so the tool returns a Markdown report and saves files.
const TEXT_INSTRUCTIONS = INSTRUCTIONS +
  "Pass up to 60 assets a call, copying names, addresses and coordinates exactly from the user or their file; never invent or guess a location. For longer lists, call once per batch of 60. " +
  "The tool returns a Markdown report (portfolio by scenario, each asset's overall score, hazard scores, impacts and the reasons for High scores) and saves an interactive HTML report (the map, table and charts for every scenario and year) plus Excel, PDF and CSV files; tell the user they can open the interactive report in a browser. " +
  "When you answer, lead with the assets and hazards that matter, quote the figures as given, say plainly that it is an indicative screening with generic damage curves, not a site-specific assessment or loss estimate, and don't give investment advice.";

// The hosted server: tool and card exactly as reviewed for the ChatGPT plugin.
const CARD_SERVER = ({
  app: APP,
  instructions:
    "Screens a list of assets (buildings, sites, facilities) anywhere in the world for physical climate risk, the kind of screening used for TCFD and ISSB (IFRS S2) disclosures: " +
    "acute hazards (river and coastal flooding, tropical cyclones, wildfire, extreme heat) and chronic hazards (temperature rise, changing rainfall, drying and drought, sea level rise), " +
    "today and in 2030, 2050 and 2100 under SSP1-2.6, SSP2-4.5 and SSP5-8.5 (CMIP6) or RCP2.6, RCP4.5 and RCP8.5 (CMIP5), each scored 1 (Very low) to 5 (Very high) from named open scientific datasets, " +
    "with expected annual damage (% of value), downtime days, days affected, working days lost to heat and value at risk from published damage and disruption curves. " +
    "If the user has a file or a long list, call screen_climate_risk with no assets: the result card opens with an upload box for CSV or Excel (up to 250 assets). " +
    "If the user lists assets in the chat or attaches a small table you can read, pass up to 60 of them, copying names, addresses and coordinates exactly; never invent or guess a location. " +
    "After it returns, keep your reply short: the card shows the map, the table, each hazard's detail, impacts and value at risk, and CSV, Excel and PDF downloads. Say plainly that it is an indicative screening with generic damage curves, not a site-specific assessment or loss estimate, and don't give investment advice.",
  tool: {
    name: "screen_climate_risk",
    title: "Screen assets for physical climate risk",
    description:
      "Use this when someone wants a physical climate risk screening of one or more assets, properties, sites or facilities anywhere in the world, for example for TCFD or ISSB (IFRS S2) climate disclosure, " +
      "a portfolio or due diligence review, or to see which sites are most exposed to flooding, storms, wildfire, heat, drought or sea level rise now and under future climate scenarios. " +
      "Returns, for each asset, scores from 1 (Very low) to 5 (Very high) for river flooding, coastal flooding, tropical cyclones, wildfire, extreme heat, temperature rise, changing rainfall, drying and drought, and sea level rise, " +
      "today and for 2030, 2050 and 2100 under SSP1-2.6, SSP2-4.5 and SSP5-8.5 or RCP2.6, RCP4.5 and RCP8.5, with the measured values and data source for each hazard, an overall score, " +
      "expected annual damage as a share of value, downtime days a year, days affected, working days lost to heat, annual losses and the present value of losses to 2050 and 2100, and a portfolio summary. " +
      "The result card shows a world map of the assets, a sortable table and each asset's detail, and lets the user download CSV, Excel and PDF files. " +
      "Call it with no assets to open the card's upload box for a CSV or Excel file. " +
      "Do not use for transition risks (carbon prices, policy), live weather or forecasts, insurance quotes or property valuations, or general questions about climate change with no assets to screen.",
    inputSchema: {
      type: "object",
      properties: {
        assets: {
          type: "array",
          maxItems: LIMITS.maxAssetsTool,
          description:
            "The assets to screen, exactly as the user gave them. Leave empty (or out) to open the upload box in the result card for a CSV or Excel file. " +
            "Each needs a name and either an address or a latitude and longitude. Never invent or guess an address or coordinates.",
          items: {
            type: "object",
            properties: {
              name: { type: "string", maxLength: 120, description: "Asset or site name, e.g. 'Rotterdam warehouse'." },
              address: { type: "string", maxLength: 300, description: "Street address or place as given, including the town and country when known." },
              city: { type: "string", maxLength: 80 },
              country: { type: "string", maxLength: 60, description: "Country name or two-letter code, if given." },
              latitude: { type: "number", minimum: -90, maximum: 90, description: "Decimal degrees, only if the user gave coordinates." },
              longitude: { type: "number", minimum: -180, maximum: 180, description: "Decimal degrees, only if the user gave coordinates." },
              type: { type: "string", maxLength: 60, description: "Asset type if given, e.g. office, warehouse, data centre, plant." },
              value: { type: "number", description: "Asset value if given (any currency), used for damage in money and the share of value at high risk." },
              revenue: { type: "number", description: "Annual revenue, rent or net operating income if given (same currency), used to value disruption." },
              ref: { type: "string", maxLength: 60, description: "The user's own asset ID, if given." },
            },
            additionalProperties: false,
          },
        },
      },
      additionalProperties: false,
    },
    annotations: { title: "Screen assets for physical climate risk", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  },
  card: {
    uri: CARD_URI,
    name: "climate-risk-card",
    title: "Physical climate risk screening",
    description: "Portfolio physical climate risk screening: a world map of the assets coloured by overall risk, a sortable table of hazard scores and impacts today and in 2030, 2050 and 2100 under SSP or RCP scenarios, each asset's detail with damage, downtime and value at risk, and CSV, Excel and PDF downloads. Opens with an upload box when no assets were given.",
    modelDescription:
      "Shows the screening on a world map and in a sortable table, with each asset's hazard scores, values and sources, and CSV, Excel and PDF downloads. " +
      "When opened with no assets it shows an upload box; when the user screens a file there, the new result is shared with you.",
    invoking: "Screening assets for climate risk…",
    invoked: "Climate risk screening ready",
    html: appHtml,
    redirectDomains: ["https://www.airandfloodconsultants.co.uk"],
  },
  run,
});
export const handleMcp = createMcpHandler(CARD_SERVER);

// The local stdio build: same tool name and inputs, no card, a description that says what comes back as text.
const T = CARD_SERVER.tool;
export const TEXT_TOOL = {
  ...T,
  description: T.description
    .replace("The result card shows a world map of the assets, a sortable table and each asset's detail, and lets the user download CSV, Excel and PDF files. Call it with no assets to open the card's upload box for a CSV or Excel file. ",
      `Returns a Markdown report and saves an interactive HTML report (map, table and charts for every scenario and year) plus Excel, PDF and CSV files. Up to ${LIMITS.maxAssetsTool} assets a call; for longer lists, call once per batch. `),
  inputSchema: {
    ...T.inputSchema,
    properties: {
      assets: { ...T.inputSchema.properties.assets, description: "The assets to screen, exactly as the user gave them (or as rows from their file). " +
        "Each needs a name and either an address or a latitude and longitude. Never invent or guess an address or coordinates." },
    },
  },
};
export const textServer = createMcpServer({ app: APP, instructions: TEXT_INSTRUCTIONS, tool: TEXT_TOOL, card: null, run });
