// c208: no line of the column beside a map is lost on pages 2 and 3 of a hazard PDF, at the longest texts the code can print.
// Spec: Climate/specs/c208 (Test plan), option B. The texts are built from written squares and windows, so parts 1 and 2 read
// no tile; part 3 makes the 108 sample PDFs, as test/unit.mjs does. "code only" marks a text the code can print and the shipped
// data cannot.
import { PDFDocument, PDFArray, decodePDFRawStream } from "pdf-lib";
import { ok, eq, sample, HAZARD_PDF_PAGES } from "./check.mjs";
import { buildHazardPdf, hazardPdfMaps, hazardPdfViews } from "../../src/report.js";
import { hazardMapDraw } from "../../src/maprender.js";
import { hazardWindow, floodWindowReply } from "../../src/window.js";
import { GRIDS, Reader, climWindowGeometry, floodWindowGeometry } from "../../src/grids.js";
import { scoreLocation, HAZARD_IDS } from "../../src/hazards.js";
import { mapNote, NO_CHANGE_NOTE, JRC_WINDOW, RIVER_MAP } from "../../src/river.js";
import { STORM_RPS } from "../../src/impacts.js";
import { HORIZONS, REPORT } from "../../src/config.js";
import { SWAP } from "../../src/ascii.js";

const { env, run, res } = await sample();
const full = res.full;
const base = full.assets.find((a) => a.ref === "P02"), ctx = run.assets.find((a) => a.ref === "P02").ctx;
const NAMES = [["short name", "Vrilissia office"], ["capitals name", "MIAMI BEACH DISTRIBUTION CENTRE AND REGIONAL HEAD OFFICE"]];
const LINES = { coast: [], border: [], drawn: true };                                  // the long coast sentence prints
const VR = [38.033, 23.833], MIA = [25.7617, -80.1918];

const build = async (asset, hazard, maps) => {
  const stats = {};
  const bytes = await buildHazardPdf({ result: full, asset, hazard, maps, reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: "https://example", stats });
  return { stats, bytes };
};
// The strings of each page of a PDF joined by spaces, without the three of the header and the one of the footer (as c166's test).
const pagesOf = async (bytes) => {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((p) => {
    const c = p.node.Contents();
    const streams = c instanceof PDFArray ? c.asArray().map((r) => doc.context.lookup(r)) : [c];
    const body = streams.map((s) => Buffer.from(decodePDFRawStream(s).decode()).toString("latin1")).join("\n");
    return [...body.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)].map((m) => Buffer.from(m[1], "hex").toString("latin1")).slice(3, -1).join(" ");
  });
};
const drawn = (t) => [...t].map((ch) => SWAP[ch] ?? ch).join("").split(/\s+/).filter(Boolean).join(" ");

// ---------------------------------------------------------------- the longest texts
const cases = [];                                              // { hazard, label, must, make(name) -> { asset, maps } }
const assetOf = (name, [latitude, longitude], hazard, scores) => ({ ...base, name, location: { ...base.location, latitude, longitude }, scores: { ...base.scores, [hazard]: scores } });
const mapsOf = (win, hazard, [lat, lon], name, riverMap) => hazardPdfViews(hazard).map((view) => hazardMapDraw(win, LINES, { lat, lon, hazard, view, name, riverMap }));

// Climate hazards: 289 copies of one written square, which also gives the asset's scores.
const cell = (over) => ({ ...Object.fromEntries(GRIDS.clim.layers.map((l) => [l.name, null])), tas_hist: 18, ...over });
const clim = (hazard, label, at, c, must = []) => cases.push({ hazard, label, must, make: async (name) => {
  const reader = { env: {}, async climWindow(lat, lon, half) { const geo = climWindowGeometry(lat, lon, half); return { ...geo, cells: Array(geo.n * geo.n).fill(c) }; } };
  const win = await hazardWindow(reader, ...at, hazard, hazardPdfViews(hazard));
  return { asset: assetOf(name, at, hazard, scoreLocation(c, { r: {}, c: {} }, {}, {}, ctx)[hazard]), maps: mapsOf(win, hazard, at, name) };
} });

const fire = (bf, extra) => cell({ fire_bf: bf, fire_yrs: 20, popd: 18888, ...extra });
const FWI = { tas_d_585_2050: 2.3, fwi_585_2050: 1.6 }, DRY = { tas_d_585_2050: 1.5, spei_hist: 0, spei_585_2050: -0.35 };
const RAISED = ["Raised one band", "people per km2"];
clim("wildfire", "dense Medium raised to High by fire weather", VR, fire(0.0055, FWI), RAISED);      // Vrilissia's text
clim("wildfire", "dense High raised to Very high by fire weather", VR, fire(0.0425, FWI), RAISED);
clim("wildfire", "dense Very high, not raised", VR, fire(0.0625, FWI), ["people per km2"]);
clim("wildfire", "code only: no fire weather data, dense Medium raised by warmer and drier", VR, fire(0.0055, DRY), RAISED);
clim("wildfire", "code only: no fire weather data, dense High raised by warmer and drier", VR, fire(0.0425, DRY), RAISED);

const WINDS = Object.fromEntries(STORM_RPS.flatMap((rp, i) => [[`storm_${rp}_hist`, 25 + 5 * i], [`storm_${rp}_fut`, 25 + 5 * i]]));
const storm = (tc34, tc64, tc96, tcmax) => cell({ tc34, tc64, tc96, tcmax, ...WINDS });
const SAME = "about the same cyclone damage", MAJOR = [SAME, "major storms"];
clim("tropical_cyclone", "Low", MIA, storm(0.044, 0.022, 0, 100), [SAME]);
clim("tropical_cyclone", "Medium, no major storm", MIA, storm(0.244, 0.044, 0, 100), [SAME]);
clim("tropical_cyclone", "High, all three rates", MIA, storm(1.244, 0.111, 0.022, 130), MAJOR);
clim("tropical_cyclone", "Very high, all three rates", MIA, storm(2.444, 0.333, 0.111, 150), MAJOR);
clim("tropical_cyclone", "code only: Medium, hurricane and major storm rates under 0.01", MIA, storm(0.2, 0.005, 0.005, 100), MAJOR);
clim("tropical_cyclone", "code only: High, major storm rate under 0.01", MIA, storm(1.244, 0.111, 0.005, 130), MAJOR);

clim("extreme_heat", "station words", MIA, cell({ hd35_hist: 1, hd30_hist: 100, hi39_hist: 1, hd35_585_2050: 9, hi39_585_2050: 9, hd30_585_2050: 120, tas_d_585_2050: 2.3 }));
const CHRONIC = cell({ tas_d_585_2050: 2.7, tas_d_585_2100: 5.5, pr_pct_585_2050: -35, pr_pct_585_2100: -45, rx5_hist: 100, rx5_d_585_2050: 35, rx5_d_585_2100: 45,
  spei_hist: 0, spei_585_2050: -0.85, spei_585_2100: -1.35, cdd_hist: 120, cdd_585_2050: 150, cdd_585_2100: 210 });
for (const h of ["temperature_rise", "precipitation_change", "drought"]) clim(h, "large change", MIA, CHRONIC);

// Flood hazards: a written 41 x 41 window of 1 km squares, each holding `byte`.
const oneKm = async (byte) => {
  const size = GRIDS.flood.layers.length * 41 * 41;
  const reader = { env: {}, async floodWindow(lat, lon, half) { return { ...floodWindowGeometry(lat, lon, half), layers: GRIDS.flood.layers.slice(), river: new Uint8Array(size).fill(byte), coastal: new Uint8Array(size).fill(byte) }; },
    async floodPoint() { const d = depths(byte === 255 ? null : byte / 10); return { r: d, c: d }; } };   // the written byte as a depth (c283)
  return floodWindowReply(reader, ...MIA, { jrc: false });
};
const depths = (v) => Object.fromEntries(GRIDS.flood.layers.map((k) => [k, Array(GRIDS.flood.rps.length).fill(v)]));
const nearBy = (v) => Object.fromEntries(GRIDS.flood.layers.flatMap((k) => [[`riv_${k}`, v], [`coast_${k}`, v]]));
const sea = cell({ msl_585_2020: 0.15, msl_585_2050: 0.45, msl_585_2100: 1.25, tas_d_585_2050: 2.3, tas_d_585_2100: 5 });
const floodScores = (hazard, depth, near1, near10) => scoreLocation(sea, { r: depths(depth), c: depths(depth) }, nearBy(near1), nearBy(near10), ctx)[hazard];
const flood = (hazard, label, { byte, depth, near1 = 0, near10 = 0, riverMap = RIVER_MAP.aqueduct1km, note }) => cases.push({ hazard, label, must: [], make: async (name) => {
  const win = { ...(await oneKm(byte)), missing: [], ...(note ? { river_note: mapNote(note) } : {}) };
  return { asset: assetOf(name, MIA, hazard, floodScores(hazard, depth, near1, near10)), maps: mapsOf(win, hazard, MIA, name, riverMap) };
} });
for (const [what, o] of [["own square no data", { byte: 255, depth: null }], ["own square dry", { byte: 0, depth: 0 }], ["own square 2 m", { byte: 20, depth: 2 }]]) {
  flood("river_flood", `1 km map, depth rises steeply, ${what}`, { ...o, note: "depth_jump" });
  flood("river_flood", `1 km map, 90 m read failed, ${what}`, { ...o, riverMap: RIVER_MAP.jrc90, note: "unavailable" });
  flood("river_flood", `code only: 1 km map, depth rises steeply and the score read 90 m, ${what}`, { ...o, riverMap: RIVER_MAP.jrc90, note: "depth_jump" });
  flood("coastal_flood", what, o);
  flood("sea_level_rise", what, { ...o, near1: what === "own square dry" ? 1 : 0, near10: 1 });
}
flood("sea_level_rise", "dry, coast within 10 km only", { byte: 0, depth: 0, near10: 1 });

// The 90 m river map: a written window of the asset's square on permanent water at the deepest byte, with a caught square and a
// square JRC marks as possibly spurious next to it.
const ninety = (label, { change, riverMap = RIVER_MAP.jrc90 }) => cases.push({ hazard: "river_flood", label, must: ["on permanent water", "line through them"], make: async (name) => {
  const reply = await oneKm(0), g = GRIDS["flood-jrc"], n = 41, at = Reader.jrcCell(...MIA), r0 = at.r - 20, c0 = at.c - 20;
  const river = new Uint8Array(reply.layers.length * n * n), mask = new Uint8Array(n * n), own = 20 * n + 20;
  for (const [k, byte, bits] of [[own, 254, 2], [own + 1, 95, 8], [own - 1, 0, 1]]) {
    reply.layers.forEach((_, li) => { river[li * n * n + k] = byte; });
    mask[k] = bits;
  }
  const views = Object.fromEntries(HORIZONS.map((h) => [h.id, { layer: reply.views[h.id].layer, notes: !change && h.family ? [...reply.views[h.id].notes, NO_CHANGE_NOTE] : reply.views[h.id].notes }]));
  const win = { r0, c0, n, res: g.res, north: g.lat0 - r0 * g.res, west: g.lon0 + c0 * g.res, rp: reply.rp, scale: reply.scale, nodata: reply.nodata,
    layers: reply.layers, bands_dm: reply.bands_dm, rings: { near: JRC_WINDOW }, river, mask, views, missing: [] };
  return { asset: assetOf(name, MIA, "river_flood", floodScores("river_flood", 25.4, 1, 1)), maps: mapsOf(win, "river_flood", MIA, name, riverMap) };
} });
ninety("90 m map, on water, no 1 km change", { change: false });
ninety("90 m map, on water, with change", { change: true });
ninety("90 m squares, the score read the 1 km map", { change: false, riverMap: RIVER_MAP.aqueduct1km });

// ---------------------------------------------------------------- 1 to 4 and 7: every case, both names, both map pages
eq(HAZARD_IDS.filter((h) => !cases.some((c) => c.hazard === h)), [], "c208: every hazard has a longest-text case");
const lost = [], cutText = [], notLong = [], morePages = [], made = new Map();
let tightest = { spare: Infinity };
for (const c of cases) for (const [tag, name] of NAMES) {
  const id = `${c.hazard}, ${c.label}, ${tag}`;
  const { asset, maps } = await c.make(name), { stats, bytes } = await build(asset, c.hazard, maps), pages = await pagesOf(bytes);
  made.set(id, { asset, maps, stats });
  [0, 1].forEach((k) => {
    const spare = stats.lowest[k + 1] - 42;
    if (spare < tightest.spare) tightest = { spare, name: `page ${k + 2} of ${id}` };
    if (stats.dropped[k] || spare < 0) lost.push(`page ${k + 2} of ${id}: ${stats.dropped[k]} dropped`);
    const whole = maps[k].note.every((t) => pages[k + 1].includes(drawn(t))) && pages[k + 1].endsWith("Indicative screening only.");
    if (!whole) cutText.push(`page ${k + 2} of ${id}`);
  });
  const text = `${pages[1]} ${pages[2]}`;
  if (!c.must.every((t) => text.includes(t))) notLong.push(`${id}: not ${JSON.stringify(c.must.filter((t) => !text.includes(t)))}`);
  // the column adds no page: the same count as with no map drawn
  const bare = await build(asset, c.hazard, [null, null]);
  if (!HAZARD_PDF_PAGES.includes(stats.pages) || stats.pages !== bare.stats.pages) morePages.push(`${id}: ${stats.pages}, without maps ${bare.stats.pages}`);
}
const at = `tightest: ${tightest.name} with ${tightest.spare?.toFixed(2)} points to spare`;
eq(lost, [], `c208: no line is lost beside a map at the longest texts (${at})`);
eq(cutText, [], `c208: each map page holds every paragraph of its notes whole and ends "Indicative screening only." (${at})`);
eq(notLong, [], "c208: the cases still print the long texts they stand for");
eq(morePages, [], `c208: every case has ${HAZARD_PDF_PAGES.join(" or ")} pages, and none gains one from its notes`);

// ---------------------------------------------------------------- 6. the lines are set closer only as far as needed
const leadOf = (id) => made.get(id)?.stats.lead;
eq(leadOf("wildfire, dense Medium raised to High by fire weather, short name"), [3, 2.5], "c208: Vrilissia's wildfire text takes 2.5 on page 3");
eq(leadOf("tropical_cyclone, code only: Medium, hurricane and major storm rates under 0.01, capitals name"), [3, 2.5], "c208: the longest cyclone text takes 2.5 on page 3");
eq(leadOf("wildfire, code only: no fire weather data, dense Medium raised by warmer and drier, capitals name"), [3, 2], "c208: the longest wildfire text takes 2 on page 3");
eq(leadOf("wildfire, dense Very high, not raised, short name")?.[0], 3, "c208: a page that loses no line keeps 3");
{
  const { asset, maps } = made.get("wildfire, dense Medium raised to High by fire weather, short name");
  const longer = [maps[0], { ...maps[1], note: [...maps[1].note, "made up ".repeat(400).trim()] }];
  const { stats, bytes } = await build(asset, "wildfire", longer), page = (await pagesOf(bytes))[2];
  eq([stats.lead, stats.dropped[0], stats.dropped[1] > 0, page.endsWith("..."), stats.lowest[2] >= 42], [[3, 2], 0, true, true, true],
    "c208: a note longer than any real one takes 2 and is still cut with \"...\" inside the page");
}

// ---------------------------------------------------------------- 5. the 108 sample PDFs are set as before
const reset = [];
let count = 0;
for (const a of full.assets.filter((x) => x.overall)) for (const h of HAZARD_IDS) {
  const { stats } = await build(a, h, await hazardPdfMaps(new Reader(env), a, h));
  count++;
  if (JSON.stringify([stats.lead, stats.dropped]) !== "[[3,3],[0,0]]") reset.push(`${a.ref} ${h}: lead ${JSON.stringify(stats.lead)}, dropped ${JSON.stringify(stats.dropped)}`);
}
eq([count, reset], [108, []], "c208: all 108 sample hazard PDFs keep 3 points on both map pages and lose no line");
