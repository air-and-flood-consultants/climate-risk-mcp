// c166: a hazard PDF prints only the scenario text and the data credits of its own hazard; every other output prints both in full.
// Spec: Climate/specs/c166 (Formula and Test plan). The texts and credit names below are written out from the spec's tables, not
// read back from the parts lists, so that a wrong tag fails here. A new hazard needs an entry in CREDITS and in PRINTED.
import { inflateRawSync } from "node:zlib";
import { PDFDocument, PDFArray, decodePDFRawStream } from "pdf-lib";
import { ok, eq, sample, HAZARD_PDF_PAGES } from "./check.mjs";
import { buildHazardPdf, buildPdf, hazardPdfModel } from "../../src/report.js";
import { toCsv, toXlsx } from "../../src/exports.js";
import { HAZARD_IDS } from "../../src/hazards.js";
import { ATTRIBUTION, ATTRIBUTION_PARTS, attributionFor, partsText, REPORT, LINKS } from "../../src/config.js";
import { METHOD, SCENARIO_PARTS, scenariosFor } from "../../src/screen.js";
import { CLIMATE_CAPTION } from "../../src/window.js";

const { res } = await sample();
const full = res.full, assets = full.assets.filter((a) => a.overall);
const model = (h) => hazardPdfModel(full, assets[0], h).method;
// The body of each page of a PDF as one string: what is drawn, without the three strings of the header and the footer.
const bodiesOf = async (bytes) => {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((p) => {
    const c = p.node.Contents();
    const streams = c instanceof PDFArray ? c.asArray().map((r) => doc.context.lookup(r)) : [c];
    const body = streams.map((s) => Buffer.from(decodePDFRawStream(s).decode()).toString("latin1")).join("\n");
    return [...body.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)].map((m) => Buffer.from(m[1], "hex").toString("latin1")).slice(3, -1).join(" ");
  });
};

// ---------------------------------------------------------------- 1. whole texts (that they are main's: docs.mjs --check)
eq([partsText(ATTRIBUTION_PARTS), attributionFor()], [ATTRIBUTION, ATTRIBUTION], "c166: with no hazard the credit parts give the whole ATTRIBUTION");
eq([partsText(SCENARIO_PARTS), scenariosFor()], [METHOD.scenarios, METHOD.scenarios], "c166: with no hazard the scenario parts give the whole METHOD.scenarios");

// ---------------------------------------------------------------- 2. tags
for (const [name, parts] of [["credit", ATTRIBUTION_PARTS], ["scenario", SCENARIO_PARTS]]) {
  const leaves = parts.flatMap((p) => p.items ?? [p]);
  eq(leaves.filter((x) => x.hazards !== "all" && !(Array.isArray(x.hazards) && x.hazards.length > 0 && x.hazards.every((h) => HAZARD_IDS.includes(h)))).map((x) => x.text), [], `c166: every ${name} part and item is tagged "all" or with known hazard ids`);
  eq(leaves.filter((x) => !HAZARD_IDS.some((h) => partsText(parts, h).includes(x.text))).map((x) => x.text), [], `c166: every ${name} part and item is printed by at least one hazard`);
}

// ---------------------------------------------------------------- 3. credits
const NAMES = {
  A1: ["Aqueduct Floods Hazard Maps v2"],
  A2: ["Baugh et al. (2024)"],
  A3: ["FLOPROS"],
  A4: ["Climate indicators: World Bank", "IPCC AR6 Interactive Atlas CMIP5"],
  A5: ["IBTrACS v04r01", "STORM wind speed"],
  A6: ["GFED5", "Quilcaille", "GPW v4"],
  A7: ["10.1017/9781009157896.011", "10.5281/zenodo.5914709", "10.5194/gmd-16-7461-2023"],
  A8a: ["Huizinga"],
  A8b: ["Hazus"],
  A8c: ["Emanuel (2011)", "Eberenz"],
  A8d: ["Foster"],
  A8e: ["USDA Forest Service"],
  A9: ["OpenStreetMap contributors (ODbL)"],
  A10: ["Natural Earth"],
};
const CREDITS = {
  river_flood: ["A1", "A2", "A3", "A8a", "A8b", "A9", "A10"],
  coastal_flood: ["A1", "A3", "A8a", "A8b", "A9", "A10"],
  tropical_cyclone: ["A5", "A8b", "A8c", "A9", "A10"],
  wildfire: ["A4", "A6", "A8b", "A8e", "A9", "A10"],
  extreme_heat: ["A4", "A8d", "A9", "A10"],
  temperature_rise: ["A4", "A9", "A10"],
  precipitation_change: ["A4", "A9", "A10"],
  drought: ["A4", "A9", "A10"],
  sea_level_rise: ["A1", "A7", "A9", "A10"],
};
for (const h of HAZARD_IDS) {
  const want = CREDITS[h];
  ok(!!want, `c166: ${h} has a written list of credits`);
  if (!want) continue;
  const t = model(h).attribution;
  eq(want.flatMap((k) => NAMES[k]).filter((n) => !t.includes(n)), [], `c166: the ${h} PDF carries the credits of its data`);
  eq(Object.keys(NAMES).filter((k) => !want.includes(k)).flatMap((k) => NAMES[k]).filter((n) => t.includes(n)), [], `c166: the ${h} PDF carries no other hazard's credits`);
}

// ---------------------------------------------------------------- 4. text and credits agree
// The name the credits use for each dataset a climate map's caption names (window.js). A dataset not listed here fails.
const CREDIT_OF = [[/IBTrACS/, "IBTrACS"], [/^GFED5/, "GFED5"], [/Quilcaille/, "Quilcaille"],
  [/^World Bank Climate Change Knowledge Portal/, "World Bank Climate Change Knowledge Portal"], [/^IPCC AR6 Interactive Atlas/, "IPCC AR6 Interactive Atlas"]];
eq(Object.keys(CLIMATE_CAPTION).length, 6, "c166: six hazards have a climate map caption");
for (const [h, c] of Object.entries(CLIMATE_CAPTION)) {
  const t = model(h).attribution;
  eq(c.licences.map((l) => l.name).filter((n) => !CREDIT_OF.some(([re, credit]) => re.test(n) && t.includes(credit))), [], `c166: every dataset the ${h} map caption names is in that PDF's credits`);
}
const S3 = "World Bank CCKP); RCP views use CMIP5", A4 = "Climate indicators: World Bank";
eq(HAZARD_IDS.filter((h) => model(h).scenarios.includes(S3) !== model(h).attribution.includes(A4)), [], "c166: a PDF names the CMIP6 and CMIP5 data in its scenario text if and only if it credits them");
eq(HAZARD_IDS.filter((h) => model(h).attribution.includes(A4)), ["wildfire", "extreme_heat", "temperature_rise", "precipitation_change", "drought"], "c166: the five hazards that read the climate indicators");

// ---------------------------------------------------------------- 5. scenario text
const BASE = "Today uses each dataset's baseline (";
const MAPS = BASE + "flood maps: JRC 90 m river maps (GloFAS v4 reanalysis; JRC does not state the years, and the reanalysis starts in 1979) with Aqueduct's change from its 1980 baseline for future views, so part of the change to 2030 may be counted twice, Aqueduct's 1980 climate where the 90 m maps are not used, and present-day sea level for coasts).";
const YEARS_TEXT = " Futures are 2030 (2020-2039), 2050 (2040-2059) and 2100 (2080-2099).";
const SETS = " SSP views use CMIP6 (SSP1-2.6, SSP2-4.5, SSP5-8.5, World Bank CCKP); RCP views use CMIP5 (RCP2.6, RCP4.5, RCP8.5, IPCC AR6 Atlas, median of 21 to 29 models, on a 2 degree grid) added to the same 1995-2014 baseline.";
const FLOOD_RUNS = " Future flood maps exist only for RCP4.5 and RCP8.5, to 2080: SSP2-4.5 and SSP5-8.5 views use the matching RCP, SSP1-2.6 and RCP2.6 use RCP4.5, and 2100 uses 2080, for flooding and sea level rise alike.";
const GAPS = " Where the CMIP5 dataset used here has no data (days above 30 C, heat index days, tropical nights, SPEI-12, sea level, fire weather), RCP views use the matching SSP (the same nominal forcing in 2100).";
const STARS = " All of these are stand-ins: this PDF stars them; see Flags.";
const CMIP7 = " The highest scenario of the newest set (CMIP7) is expected to give less forcing than SSP5-8.5 (van Vuuren et al. 2026).";
// c041's sentences: the first two close every text, the third only rainfall's.
const ORDER = " A hazard can score lower under a higher scenario than under the next lower one for the same year: scores follow the data and are not put in order. Where that happens, a note says so in the asset's detail in the card, the Notes columns of the CSV and Excel files, and the hazard PDFs.";
const RAIN = " IPCC AR6 projects \"no discernible differences\" in precipitation changes between SSPs in 2021-2040 (Working Group I, Chapter 4, page 556).";
const END = CMIP7 + ORDER;
// c106's sentences on the wettest 5 days: rainfall's only, before the CMIP7 sentence.
const DOWNPOURS = " The wettest 5 days are a multi-day total from global climate models, not a measure of short downpours. Published research points to short heavy rain increasing, by amounts that differ between places; this tool does not estimate that change. The change in the wettest 5 days may read low: averaged over IPCC regions, the high scenario's change by 2100 is below the IPCC's lower bound for 4 C of warming in most of the 13 regions AFC tested, and the reason is not known.";
const INDICATORS = BASE + "climate indicators 1995-2014).";
const HEAT = INDICATORS + YEARS_TEXT + SETS + GAPS + STARS + END;
const PRINTED = {
  river_flood: MAPS + YEARS_TEXT + FLOOD_RUNS + STARS + END,
  coastal_flood: MAPS + YEARS_TEXT + FLOOD_RUNS + STARS + END,
  tropical_cyclone: BASE + "cyclones 1980-2024)." + YEARS_TEXT +
    " Future cyclone damage scales STORM's one future run (SSP5-8.5, 2015-2050) by global warming, up to that run's own change and no further; RCP views use the matching SSP's warming." + STARS + END,
  wildfire: BASE + "climate indicators 1995-2014; wildfire 2001-2020)." + YEARS_TEXT + SETS + GAPS + " Where a site has no fire weather data, wildfire damage keeps today's burn chance." + STARS + END,
  extreme_heat: HEAT,
  temperature_rise: INDICATORS + YEARS_TEXT + SETS +
    " Temperature rise is the median of the climate models at the asset's location, measured from 1995-2014. It is not the IPCC's assessed global warming (AR6 Working Group I, Table 4.5), which puts 1995-2014 about 0.85 C above 1850-1900 for the world as a whole." + END,
  precipitation_change: INDICATORS + YEARS_TEXT + SETS + DOWNPOURS + END + RAIN,
  drought: HEAT,
  sea_level_rise: MAPS + YEARS_TEXT + FLOOD_RUNS + GAPS + STARS + END,
};
for (const h of HAZARD_IDS) {
  ok(!!PRINTED[h], `c166: ${h} has a written scenario text`);
  eq(model(h).scenarios, PRINTED[h], `c166: the scenario text of the ${h} PDF`);
}
eq(HAZARD_IDS.map((h) => [h, model(h).scenarios.split("this PDF stars them; see Flags").length - 1]),
  HAZARD_IDS.map((h) => [h, h === "temperature_rise" || h === "precipitation_change" ? 0 : 1]), "c166: seven PDFs point to their stars and Flags once; temperature rise and rainfall, with no borrowed data, do not");

// ---------------------------------------------------------------- 6 and 7. all 108 PDFs: room, the texts as drawn, the credits block
// The maps are left out: the method pages do not depend on them. Room is the number of limit lines (8.2 points on an 11.2 pitch,
// none below y = 66) the PDF can still take before a page more than HAZARD_PDF_PAGES allows; a new page starts at 511.28 and takes 40.
// Ten lines is a standing warning: a wording change that trips it goes to the orchestrator before it reaches a sixth page.
const PER_PAGE = 40, MOST = Math.max(...HAZARD_PDF_PAGES);
let made = 0, tightest = { room: Infinity, name: "" };
const badPages = [], badText = [], split = [];
for (const a of assets) for (const h of HAZARD_IDS) {
  const stats = {}, name = `${a.ref} ${h}`;
  const bytes = await buildHazardPdf({ result: full, asset: a, hazard: h, maps: [null, null], reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: "https://example", stats });
  made++;
  if (!HAZARD_PDF_PAGES.includes(stats.pages)) badPages.push(`${name}: ${stats.pages}`);
  const room = (stats.end < 66 ? 0 : Math.floor((stats.end - 66) / 11.2) + 1) + PER_PAGE * (MOST - stats.pages);
  if (room < tightest.room) tightest = { room, name };
  const bodies = await bodiesOf(bytes), m = model(h), method = bodies.slice(3).join(" ");
  if (!method.includes(m.scenarios) || method.includes("the card flags these")) badText.push(name);
  const head = bodies.findIndex((t) => t.includes("Data and licences"));
  if (head !== bodies.length - 1 || !bodies[head].includes(`Data and licences ${m.attribution}`)) split.push(name);
}
eq([made, badPages], [108, []], `c166: all 108 sample hazard PDFs have ${HAZARD_PDF_PAGES.join(" or ")} pages`);
ok(tightest.room >= 10, `c166: every sample hazard PDF has at least 10 lines of room before a page more (tightest: ${tightest.name} with ${tightest.room})`);
eq(badText, [], "c166: every hazard PDF draws its own scenario text, and none says \"the card flags these\"");
eq(split, [], "c166: in every hazard PDF the \"Data and licences\" heading and the whole of its credits are on the last page together");
// The check above only bites while some sample PDF's block falls on a page edge, which the wording decides. So walk one over an
// edge: each step adds at most one line above the block, and 65 steps add more than a page holds.
const splitAt = [];
for (let n = 0; n <= 64; n++) {
  const longer = { ...full, method: { ...full.method, scale: full.method.scale + " word".repeat(25 * n) } };
  const bodies = await bodiesOf(await buildHazardPdf({ result: longer, asset: assets[0], hazard: "river_flood", maps: [null, null], reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: "https://example" }));
  if (bodies.findIndex((t) => t.includes("Data and licences")) !== bodies.length - 1) splitAt.push(n);
}
eq(splitAt, [], "c166: the credits block stays whole wherever the text above it ends");

// ---------------------------------------------------------------- 8. the full texts elsewhere
const portfolio = (await bodiesOf(await buildPdf({ result: full, image: null, reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: LINKS.pdfFooter }))).join(" ");
ok(portfolio.includes(ATTRIBUTION), "c166: the portfolio PDF still carries the whole ATTRIBUTION");
ok(toCsv(full, LINKS.exportFooter).includes(ATTRIBUTION), "c166: the CSV still carries the whole ATTRIBUTION");
// the .xlsx is a ZIP: read each entry from the central directory, inflating the deflated ones
const xlsx = Buffer.from(await toXlsx(full, LINKS.exportFooter)), end = xlsx.length - 22, sheets = [];
for (let i = 0, p = xlsx.readUInt32LE(end + 16); i < xlsx.readUInt16LE(end + 10); i++) {
  const method = xlsx.readUInt16LE(p + 10), size = xlsx.readUInt32LE(p + 20), local = xlsx.readUInt32LE(p + 42);
  const start = local + 30 + xlsx.readUInt16LE(local + 26) + xlsx.readUInt16LE(local + 28), raw = xlsx.subarray(start, start + size);
  sheets.push((method === 8 ? inflateRawSync(raw) : raw).toString("utf8"));
  p += 46 + xlsx.readUInt16LE(p + 28) + xlsx.readUInt16LE(p + 30) + xlsx.readUInt16LE(p + 32);
}
ok(sheets.some((s) => s.includes(ATTRIBUTION)), "c166: the Excel workbook still carries the whole ATTRIBUTION");
