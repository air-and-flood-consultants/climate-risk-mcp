// Unit and integration tests that need no server and no network: the worker's modules run in Node against the
// real hazard grids in public/grids (test/env.mjs stands in for the ASSETS and EXPORTS bindings).
//   node test/unit.mjs
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { inflateRawSync, inflateSync, gzipSync } from "node:zlib";
import { mapHeaders, cleanAssets } from "../src/input.js";
import { parseCoords, coordsOf, countryCode, locateAll, choosePlace, searchText, NOMINATIM } from "../src/geocode.js";
import { screenPortfolio, buildResult, METHOD, riskOf } from "../src/screen.js";
import { PAGES } from "../src/pages.js";
import { HAZARDS, viewOf, scoreLocation, climateOf, climateScores, bandMeasures, toward0, printed, heatDays, BAND_CUTS, BAND_MEASURES, CLIMATE_IDS,
  FLOOD_DEPTH_BANDS_M, FLOOD_RINGS, SEA_LEVEL_DEPTH_BAND_M } from "../src/hazards.js";
import { Reader, GRIDS, floodWindowGeometry, climWindowGeometry } from "../src/grids.js";
import { floodSquare, floodSquares, floodFill, floodTip, climSquares, bandFill, seaLevelFill, cellTip } from "../src/charts.js";
import { testPoints, tilesFor } from "../scripts/tile-set.mjs";
import { toCsv, toXlsx } from "../src/exports.js";
import { buildPdf } from "../src/report.js";
import { handleApi, serveExport } from "../src/api.js";
import { floodWindowReply, hazardWindow } from "../src/window.js";
import { SWAP } from "../src/ascii.js";
import { png, rasterise, FONT_5X7, printable, mapWindow, mapFrame, basemapFor, hazardMapDraw, hazardMap, pngLayout, mapPng, mapFileName, clipSegment, clipLine, legendSwatch, NoView } from "../src/maprender.js";
import { handleMcp, textServer, CARD_URI, appHtml } from "../src/tool.js";
import { serveDemo, SAMPLE_ASSETS } from "../src/demo.js";
import { REPORT, HORIZONS, ATTRIBUTION, BANDS } from "../src/config.js";
import * as I from "../src/impacts.js";
import { jrcPick } from "../src/screen.js";
import { fakeEnv } from "./env.mjs";
let failures = 0, passed = 0;
const ok = (cond, msg) => { if (cond) { passed++; } else { failures++; console.log("FAIL", msg); } };
const eq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), `${msg}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);

// ---------------------------------------------------------------- tests in files of their own (test/unit/*.test.mjs)
// New tests go in a file of their own under test/unit/, not in this file (c096; rules in test/unit/check.mjs).
{
  const { readdirSync } = await import("node:fs");
  const { tally } = await import("./unit/check.mjs");
  for (const f of readdirSync(new URL("./unit/", import.meta.url)).filter((x) => x.endsWith(".test.mjs")).sort()) {
    const p0 = tally.passed, f0 = tally.failures;
    try { await import(`./unit/${f}`); }
    catch (e) { tally.failures++; console.log("FAIL", `test/unit/${f} stopped: ${e?.stack || e}`); }
    console.log(`${tally.failures > f0 ? "    " : "ok  "} test/unit/${f} (${tally.passed - p0} passed, ${tally.failures - f0} failed)`);
  }
  passed += tally.passed; failures += tally.failures;
}

// ---------------------------------------------------------------- input
const mh = mapHeaders(["Site Name", "Street Address", "City", "Country", "Lat", "Long"]);
eq([mh.name, mh.address, mh.city, mh.country, mh.latitude, mh.longitude], [0, 1, 2, 3, 4, 5], "header aliases");
eq(mapHeaders(["Asset ID", "Property", "Site Latitude", "Site Longitude"]).latitude, 2, "loose latitude header");
eq(parseCoords("51.5072, -0.1276"), { lat: 51.5072, lon: -0.1276 }, "decimal coordinates");
eq(parseCoords("33.86S 151.21E"), { lat: -33.86, lon: 151.21 }, "hemisphere letters");
eq(parseCoords("12 Station Road"), null, "an address is not coordinates");
eq(parseCoords("12 34"), null, "integers are not coordinates");
eq(coordsOf({ latitude: "0", longitude: "0" }), null, "0,0 refused");
eq(coordsOf({ latitude: 95, longitude: 10 }), null, "latitude out of range");
eq(countryCode("UK"), "gb", "UK -> gb"); eq(countryCode("United States"), "us", "country name -> code");
const c = cleanAssets([{ name: "  A  ", lat: "1.5", lon: "2.5", value: "£1,200,000" }, {}, { address: "x" }]);
eq([c.assets.length, c.assets[0].name, c.assets[0].latitude, c.assets[0].value, c.assets[1].name], [2, "A", "1.5", 1200000, "x"], "cleanAssets");
eq(cleanAssets([{ name: "B", lat: 1, lon: 2, revenue: "$2.5m" }]).assets[0].revenue, null, "a multiple is not read as a plain number (c214)");
eq(mapHeaders(["Name", "Lat", "Lon", "Annual turnover"]).revenue, 3, "revenue header alias");
console.log(`ok   input parsing (${passed} checks)`);

// ---------------------------------------------------------------- place names (Nominatim answers recorded in test/fixtures)
// Seen in Claude, 4 Dec 2026: "our sites in Miami, Rotterdam and Manila" put Manila in California (the model passed
// address "Manila" and city "Manila", searched as "Manila, Manila"), and "Manila, Philippines" was refused as a region.
{
  const fixtures = JSON.parse(readFileSync(new URL("./fixtures/nominatim.json", import.meta.url), "utf8"));
  const searched = [];
  const realFetch = globalThis.fetch, gap = NOMINATIM.gapMs;
  globalThis.fetch = async (url) => {
    const u = new URL(String(url));
    if (u.host !== "nominatim.openstreetmap.org") throw new Error(`unexpected fetch ${u.host}`);
    const key = `${u.searchParams.get("q")}|${u.searchParams.get("countrycodes") || ""}`;
    searched.push(key);
    return new Response(JSON.stringify(fixtures[key] || []), { headers: { "content-type": "application/json" } });
  };
  NOMINATIM.gapMs = 0;
  try {
    const one = async (a) => { const x = { name: "t", ...a }; await locateAll([x]); return x; };
    eq(searchText({ address: "Manila", city: "Manila" }), "Manila", "address and city said once");
    eq(searchText({ address: "Manila, Philippines", country: "Philippines" }), "Manila, Philippines", "country already in the address");
    eq(searchText({ address: "12 Manila Road", city: "Manila" }), "12 Manila Road, Manila", "a city named in a street name is kept");
    eq(searchText({ address: "Bahnhofstrasse 45, Zurich", city: "Zürich" }), "Bahnhofstrasse 45, Zurich", "accents ignored when matching");

    const m = await one({ name: "Manila site", address: "Manila", city: "Manila" });
    eq(searched.at(-1), "Manila|", "Manila: searched once as Manila, not Manila, Manila");
    ok(m.location?.country_code === "PH" && Math.abs(m.location.latitude - 14.59) < 0.05 && m.location.precision === "city centre",
      `Manila (address and city) is in the Philippines, at the city centre: ${JSON.stringify(m.location || m.problem)}`);
    const mp = await one({ address: "Manila, Philippines" });
    ok(mp.location?.country_code === "PH" && !mp.problem, `"Manila, Philippines" is located, not refused as a region: ${JSON.stringify(mp.location || mp.problem)}`);
    const mc = await one({ city: "Manila", country: "Philippines" });
    ok(mc.location?.country_code === "PH" && searched.at(-1) === "Manila|ph", "Manila with the country: searched within the Philippines");
    ok(choosePlace(fixtures["Manila, Manila|"])?.r?.address?.country_code === "ph", "even 'Manila, Manila' (California first) picks the Philippines");

    for (const [q, cc, lat] of [["Miami", "US", 25.77], ["Rotterdam", "NL", 51.92], ["Jakarta", "ID", -6.18], ["Lagos", "NG", 6.46], ["Santiago", "CL", -33.44], ["Moscow", "RU", 55.75]]) {
      const x = await one({ address: q });
      ok(x.location?.country_code === cc && Math.abs(x.location.latitude - lat) < 0.05, `${q}: ${cc} centre (${JSON.stringify(x.location || x.problem)})`);
    }
    const cam = await one({ address: "Cambridge" });
    ok(!cam.location && /more than one country/.test(cam.problem || "") && /United Kingdom/.test(cam.problem) && /Massachusetts/.test(cam.problem) && /Add the country/.test(cam.problem),
      `Cambridge is ambiguous, not guessed: ${cam.problem}`);
    const spr = await one({ address: "Springfield", country: "USA" });
    ok(!spr.location && /Add the state or region/.test(spr.problem || "") && searched.at(-1) === "Springfield|us", `Springfield, USA asks for the state: ${spr.problem}`);
    const geo = await one({ address: "Georgia" });
    ok(!geo.location && /^Only found as a region/.test(geo.problem || ""), "a country or state alone is refused as a region");

    // the model and the text report say which assets sit at a town or city centre
    const run = await screenPortfolio([{ name: "Manila site", address: "Manila", city: "Manila" }, { name: "Rotterdam DC", latitude: 51.952, longitude: 4.045 }], fakeEnv(), {});
    const out = buildResult(run, "2026-12-05");
    const note = out.text.split("\n").find((l) => l.startsWith("Located from a place name only")) || "";
    ok(note.includes("Manila site (Manila, Capital District, Metro Manila, Philippines)") && !note.includes("Rotterdam"),
      `model text names the assets located from a place name: ${note.slice(0, 120)}`);
    eq(out.full.assets[0].country, "Philippines", "Manila site: country Philippines");
  } finally {
    globalThis.fetch = realFetch;
    NOMINATIM.gapMs = gap;
  }
  console.log("ok   place names: Manila in the Philippines, ambiguous names refused, centres named");
}

// ---------------------------------------------------------------- impact functions (reference values from AFC's v2 research note of 4 December 2026, not in this repository; sources in src/impacts.js)
const pc = (x) => Math.round(x * 1000) / 10;
eq([30, 40, 50, 60, 70, 80].map((v) => pc(I.windDamageRatio(v, 62.95))), [0.2, 5.4, 21.7, 43.8, 62.7, 75.6], "Emanuel wind curve, NA1 mid v_half");
eq([40, 50, 60, 70, 80].map((v) => pc(I.windDamageRatio(v, 87.6))), [1.2, 5.7, 14.5, 26.8, 40.3], "Emanuel wind curve, NA2 mid v_half");
eq(Math.round(I.floodDamageRatio(1, "com", "EU") * 1000) / 1000, 0.18, "JRC Europe commercial at 1 m x 0.6");
eq(Math.round(I.floodDamageRatio(9, "res", "AS") * 1000) / 1000, 0.6, "JRC curve capped at 6 m (60% damageable)");
eq(Math.round(I.wbgt(35, 50) * 10) / 10, 34.8, "BoM simplified WBGT");
ok(Math.abs(I.workLoss(34.8, "moderate") - 0.554) < 0.01, "Foster work capacity at WBGT 34.8, moderate work");
eq(["Warehouse", "Block of flats", "Data centre", "Chemical plant", "Winery", "", "Retail park"].map((t) => I.assetClass(t).key),
  ["warehouse", "residential", "data_centre", "industrial", "agricultural", "assumed_office", "retail"], "asset type classes");
// c068: the data centre pattern keeps data centres and stops catching distribution centres ("DC"), places and words that
// contain "colo" or "server" (Colorado, Cologne, colour, observer). Each row: type text, class after the change.
const dcTypes = [
  ["DC", "assumed_office"], ["Grocery DC", "assumed_office"], ["Regional DC", "assumed_office"],
  ["Distribution DC", "warehouse"], ["Distribution centre (DC)", "warehouse"], ["Washington DC office", "office"],
  ["Colorado office", "office"], ["Cologne office", "office"], ["Colombo port", "industrial"], ["Colour works", "industrial"],
  ["Ecology centre", "assumed_office"], ["Observer station", "assumed_office"],
  ["Data-centre", "data_centre"], ["Co-location facility", "data_centre"],
  ["Data centre", "data_centre"], ["Data center", "data_centre"], ["Datacenter", "data_centre"], ["Colocation facility", "data_centre"],
  ["Colo", "data_centre"], ["Server farm", "data_centre"], ["Server room", "data_centre"],
  ["Hosting DC", "data_centre"], ["DC hosting", "data_centre"], ["Data warehouse", "warehouse"], ["Warehouse", "warehouse"],
  ["Servers", "data_centre"], ["Co-lo", "data_centre"], ["Data DC", "data_centre"], ["Hyperscale DC", "data_centre"],
  ["Edge DC", "assumed_office"], ["Tier III DC", "assumed_office"], ["Webserver room", "assumed_office"], ["Colocated hall", "assumed_office"],
];
eq(dcTypes.map(([t]) => I.assetClass(t).key), dcTypes.map(([, k]) => k), "data centre type pattern (c068)");
eq(I.assetClass("DC").label, "Office (assumed: type not recognised)", "a bare DC shows as an assumed office (c068)");
// c074: an empty type and a type that matches no class are both the assumed office, with their own labels and the same numbers
const noType = "Office (assumed: no type given)", notRecognised = "Office (assumed: type not recognised)";
const fallbackInputs = ["", "   ", null, undefined, "School", "Laboratory", "Car park", "Edge DC"];
eq(fallbackInputs.map((t) => I.assetClass(t).label), [noType, noType, noType, noType, notRecognised, notRecognised, notRecognised, notRecognised],
  "empty type says no type given, an unmatched type says not recognised (c074)");
eq(fallbackInputs.map((t) => I.assetClass(t).key), fallbackInputs.map(() => "assumed_office"), "both fallbacks keep the key assumed_office (c074)");
const classFields = (c, skip) => ["key", "label", "occ", "hazus", "months", "recapture", "wind", "heat"].filter((f) => !skip.includes(f)).map((f) => c[f]);
eq(classFields(I.assetClass("School"), ["label"]), classFields(I.assetClass(""), ["label"]), "unrecognised and empty types take the same constants (c074)");
eq(classFields(I.assetClass(""), ["key", "label"]), classFields(I.assetClass("Office"), ["key", "label"]), "the fallback is still the office class (c074)");
// Hospitals (Hazus COM6) are their own class; clinics and medical offices (COM7) keep the office months
eq(["City Hospital", "Hospitals", "Hospitality suite", "Medical centre", "Clinic", "Healthcare", "Care home"].map((t) => I.assetClass(t).key),
  ["hospital", "hospital", "hotel", "healthcare", "healthcare", "healthcare", "care_home"], "hospital and clinic asset type classes");
eq([I.assetClass("Hospital").hazus, I.assetClass("Clinic").hazus, I.assetClass("Clinic").label], ["COM6", "COM7", "Clinic and medical office"], "hospital COM6, clinic COM7 and its label");
eq(I.CLASS_LIST.length, 11, "eleven asset classes");
const fi = I.floodImpact([0.3, 0.6, 0.9, 1.2, 1.8, 2.6], { cls: I.assetClass("Office"), region: "AS" });
const fp = I.floodImpact([0.3, 0.6, 0.9, 1.2, 1.8, 2.6], { cls: I.assetClass("Office"), region: "AS", protection: 100 });
ok(fi.ead > fp.ead && fp.ead > 0 && fp.downtime_days < fi.downtime_days, "flood protection lowers damage and downtime");
eq(I.floodImpact([0, 0, 0, 0, 0, 0], { cls: I.assetClass("Office"), region: "EU" }).ead, 0, "dry site has no flood damage");
ok(Math.abs(I.presentValue({ 2026: 1, 2090: 1 }, 2050, { rate: 0.035 }) - 17.06) < 0.05, "present value of 1 a year 2026-2050 at 3.5%");
// Value at risk, 11 Dec 2026: the HM Treasury Green Book declining schedule (3.00% years 1 to 30, 2.50% years 31 to 75), forward rates.
// Reference values from the spec of item c015 (arithmetic checked with climate_calc.py).
const near = (x, y, tol) => Math.abs(x - y) < tol;
ok(near(I.presentValue({ 2026: 1, 2090: 1 }, 2050, { rate: 0.035 }), 17.0584, 1e-3), "present value of 1 a year to 2050 at a flat 3.5%: 17.0584");
ok(near(I.presentValue({ 2026: 1, 2090: 1 }, 2050), 17.9355, 1e-3) && near(I.presentValue({ 2026: 1, 2090: 1 }, 2100), 31.5197, 1e-3), "present value of 1 a year, Green Book schedule: 17.9355 to 2050, 31.5197 to 2100");
ok(near(I.presentValue({ 2026: 1, 2090: 1 }, 2050, { rate: 0 }), 25, 1e-3) && near(I.presentValue({ 2026: 1, 2090: 1 }, 2100, { rate: 0 }), 75, 1e-3), "present value of 1 a year at rate 0: 25 to 2050, 75 to 2100");
ok(near(I.presentValue({ 2026: 0, 2056: 0, 2057: 1, 2058: 0 }, 2057), 0.401938, 1e-6), "Green Book discount factor at year 31 is 1.03^-30 / 1.025 = 0.401938");
ok(near(I.presentValue({ 2026: 0, 2055: 0, 2056: 1, 2057: 0 }, 2056), 0.4120, 5e-5) && near(I.presentValue({ 2026: 0, 2100: 0, 2101: 1, 2102: 0 }, 2101), 0.1356, 5e-5),
  "Green Book discount factors equal the printed ones in Annex A (Discount factors) (HM Treasury 2026) to its four places: year 30 is 0.4120, year 75 is 0.1356");
ok(near(I.presentValue({ 2026: 1.0, 2030: 1.1, 2050: 1.5, 2090: 2.5 }, 2050), 22.0038, 1e-3) && near(I.presentValue({ 2026: 1.0, 2030: 1.1, 2050: 1.5, 2090: 2.5 }, 2100), 49.1151, 1e-3),
  "worked example 1: a rising loss, Green Book present value 22.0038 to 2050 and 49.1151 to 2100");
ok(near(I.presentValue({ 2026: 1.0, 2030: 1.1, 2050: 1.5, 2090: 2.5 }, 2050, { rate: 0 }), 31.45, 1e-3) && near(I.presentValue({ 2026: 1.0, 2030: 1.1, 2050: 1.5, 2090: 2.5 }, 2100, { rate: 0 }), 136.95, 1e-3),
  "worked example 1: the same loss undiscounted, 31.45 to 2050 and 136.95 to 2100");
ok(near(I.presentValue({ 2026: 0, 2030: 0, 2090: 1 }, 2100), 11.1160, 1e-3) && near(I.presentValue({ 2026: 0, 2030: 0, 2090: 1 }, 2100, { rate: 0.035 }), 8.4732, 1e-3),
  "worked example 3: a loss that starts in 2030, 11.1160 on the schedule and 8.4732 at 3.5% to 2100");
// 1-in-100 event damage (worked example 2): the flood and cyclone damage ratios at the 1-in-100-year depth and wind
ok(near(fi.dr100, 0.43284, 1e-9) && fp.dr100 === 0, "1-in-100 flood damage ratio 0.43284 at 1.8 m (commercial, Asia), and 0 where protection is 1 in 100 years");
ok(near(I.windDamageRatio(40 / 0.88, 70.8), 0.077522, 1e-6), "1-in-100 cyclone damage ratio 0.077522 at a 10-minute wind of 40 m/s in the North Indian region");
// Flood downtime days: Hazus Table 14.12 full restoration months (physical mid-point + add-ons), months x 30.4 x ramp, capped at 24 months
{
  const near = (a, b, tol, msg) => ok(Math.abs(a - b) < tol, `${msg}: got ${a}, want ${b}`);
  const down = (type, depth, dr) => I.floodDowntimeDays(depth, I.assetClass(type), dr);
  near(down("Office", 1, 0.2), 425.6, 1e-9, "Office 0-1.2 m: 14 months");
  near(down("Office", 2, 0.3), 562.4, 1e-9, "Office 1.2-2.4 m: 18.5 months");
  near(down("Office", 3, 0.3), 729.6, 1e-9, "Office 2.4-3.7 m: 25 months, capped at 24");
  near(down("Office", 0.3, 0.05), 212.8, 1e-9, "Office at 0.3 m: 14 months x ramp of 0.5");
  near(down("Clinic", 1, 0.2), 425.6, 1e-9, "Clinic (COM7) takes the office row (COM4)");
  near(down("Clinic", 2, 0.3), 562.4, 1e-9, "Clinic 1.2-2.4 m: 18.5 months");
  near(down("Clinic", 3, 0.3), 729.6, 1e-9, "Clinic 2.4-3.7 m: 25 months, capped at 24");
  near(down("Warehouse", 1, 0.2), 486.4, 1e-9, "Warehouse 0-1.2 m: 16 months");
  near(down("Warehouse", 2, 0.3), 668.8, 1e-9, "Warehouse 1.2-2.4 m: 22 months");
  near(down("Warehouse", 3, 0.3), 729.6, 1e-9, "Warehouse 2.4-3.7 m: 31 months, capped at 24");
  near(down("Block of flats", 1, 0.2), 380, 1e-9, "Residential 0-1.2 m: 12.5 months");
  near(down("Block of flats", 2, 0.3), 486.4, 1e-9, "Residential 1.2-2.4 m: 16 months");
  near(down("Block of flats", 3, 0.3), 547.2, 1e-9, "Residential 2.4-3.7 m: 18 months");
  near(down("Hotel", 1, 0.2), 380, 1e-9, "Hotel 0-1.2 m: 12.5 months");
  near(down("Hotel", 2, 0.3), 486.4, 1e-9, "Hotel 1.2-2.4 m: 16 months");
  near(down("Hotel", 3, 0.3), 547.2, 1e-9, "Hotel 2.4-3.7 m: 18 months");
  near(down("Retail park", 1, 0.2), 486.4, 1e-9, "Retail 0-1.2 m: 16 months");
  near(down("Retail park", 2, 0.3), 668.8, 1e-9, "Retail 1.2-2.4 m: 22 months");
  near(down("Retail park", 3, 0.3), 729.6, 1e-9, "Retail 2.4-3.7 m: 31 months, capped at 24");
  near(down("Retail park", 2, 0.6), 668.8, 1e-9, "Retail total loss at 2 m takes the 22-month repair, not 18");
  near(down("Data centre", 1, 0.2), 547.2, 1e-9, "Data centre 0-1.2 m: 18 months");
  near(down("Data centre", 2, 0.3), 729.6, 1e-9, "Data centre 1.2-2.4 m: 24 months");
  near(down("Data centre", 4, 0.3), 729.6, 1e-9, "Data centre at 3.7 m or deeper: 33 months, capped at 24");
  near(down("Chemical plant", 1, 0.2), 182.4, 1e-9, "Industrial: 6 months");
  near(down("Chemical plant", 4, 0.6), 547.2, 1e-9, "Industrial total loss: 18 months (AFC reading of Hazus 14.2.9)");
  // c050: industrial and agricultural total loss takes 18 months; every repair band keeps its one Hazus row (6 and 6.5 months)
  eq([I.assetClass("Chemical plant").months, I.assetClass("Winery").months], [[6, 6, 6, 18], [6.5, 6.5, 6.5, 18]], "industrial and agricultural months: 18 in the total-loss slot only (c050)");
  near(down("Chemical plant", 2, 0.3), 182.4, 1e-9, "Industrial 1.2-2.4 m, repair: 6 months");
  near(down("Chemical plant", 3, 0.3), 182.4, 1e-9, "Industrial 2.4-3.7 m, repair: 6 months");
  near(down("Chemical plant", 4, 0.3), 547.2, 1e-9, "Industrial at 3.7 m or deeper: total loss, 18 months");
  near(down("Chemical plant", 3.7, 0.3), 547.2, 1e-9, "Industrial at exactly 3.7 m: total loss (the rule is 3.7 m or deeper)");
  near(down("Chemical plant", 2, 0.55), 547.2, 1e-9, "Industrial at 55% damage: total loss, 18 months");
  near(down("Winery", 1, 0.2), 197.6, 1e-9, "Agricultural: 6.5 months");
  near(down("Winery", 2, 0.3), 197.6, 1e-9, "Agricultural 1.2-2.4 m, repair: 6.5 months");
  near(down("Winery", 3, 0.3), 197.6, 1e-9, "Agricultural 2.4-3.7 m, repair: 6.5 months");
  near(down("Winery", 4, 0.6), 547.2, 1e-9, "Agricultural total loss: 18 months (AFC reading of Hazus 14.2.9)");
  near(down("Winery", 2, 0.55), 547.2, 1e-9, "Agricultural at 55% damage: total loss, 18 months");
  near(down("Winery", 2, 0.5), 547.2, 1e-9, "Agricultural at exactly 50% damage: total loss (the rule is 50% or more)");
  near(down("Office", 0, 0), 0, 1e-9, "no depth, no downtime");
  // worked example: 0.3 to 2.6 m at 2 to 1000 years, office, Asia commercial curve
  const dtA = [0.3, 0.6, 0.9, 1.2, 1.8, 2.6];
  const fw = I.floodImpact(dtA, { cls: I.assetClass("Office"), region: "AS" });
  near(fw.downtime_days, 191.3756, 1e-6, "office worked example: flood downtime days a year");
  near(fw.ead, 0.12076908, 1e-9, "office worked example: expected annual damage is unchanged by the downtime");
  // c050 worked example 1: total loss from the 10-year flood on the Central and South America industrial curve (r = 0.50676 at 0.9 m)
  const fic = I.floodImpact(dtA, { cls: I.assetClass("Chemical plant"), region: "CS" });
  near(fic.downtime_days, 132.24, 1e-6, "industrial worked example (CS): flood downtime days a year, 77.52 before c050");
  near(I.floodImpact(dtA, { cls: I.assetClass("Winery"), region: "CS" }).downtime_days, 136.42, 1e-6, "agricultural worked example (CS): flood downtime days a year, 83.98 before c050");
  near(fic.downtime_days * (1 - I.assetClass("Chemical plant").recapture) / 365 * 100, 0.7246, 1e-4, "industrial worked example (CS): flood share of operations lost (class recapture), 0.4248% before c050");
  // c050 worked example 2: on the North America curve no depth reaches total loss (r = 0.4872 at 2.6 m), so nothing moves
  near(I.floodImpact(dtA, { cls: I.assetClass("Chemical plant"), region: "NA" }).downtime_days, 77.52, 1e-6, "industrial worked example (NA): no total loss, 77.52 days a year as before c050");
  // hospitals (COM6, c007) on the full restoration months [24, 30, 30, 24]: 24 months from 0.6 m, at the 24-month cap
  near(down("Hospital", 0.3, 0.1), 364.8, 1e-9, "Hospital at 0.3 m: 24 months x ramp of 0.5");
  near(down("Hospital", 1, 0.2), 729.6, 1e-9, "Hospital 0-1.2 m: 24 months");
  near(down("Hospital", 3, 0.3), 729.6, 1e-9, "Hospital 2.4-3.7 m: 30 months, capped at 24");
  near(down("Hospital", 4, 0.3), 729.6, 1e-9, "Hospital total loss: 24 months");
  const fh = I.floodImpact(dtA, { cls: I.assetClass("Hospital"), region: "AS" });
  near(fh.downtime_days, 310.08, 1e-6, "hospital worked example: flood downtime days a year (clinic 191.3756)");
  eq(fh.ead, fw.ead, "hospital and office worked examples have the same flood damage");
  // a total loss never takes less than the repair at the same depth (AFC assumption), so downtime does not fall as water deepens
  near(I.floodDowntimeDays(1.9, I.assetClass("Retail"), I.floodDamageRatio(1.9, "com", "OC")), 668.8, 1e-9, "retail, Oceania, 1.9 m: repair, 22 months");
  near(I.floodDowntimeDays(2.0, I.assetClass("Retail"), I.floodDamageRatio(2.0, "com", "OC")), 668.8, 1e-9, "retail, Oceania, 2.0 m: total loss, still 22 months");
  const typeOf = { hotel: "Hotel", data_centre: "Data centre", warehouse: "Warehouse", care_home: "Care home", residential: "Block of flats", industrial: "Chemical plant",
    agricultural: "Winery", retail: "Retail park", healthcare: "Clinic", hospital: "Hospital", office: "Office" };
  eq(I.CLASS_LIST.map((c) => c.key).filter((k) => !typeOf[k]), [], "downtime sweep names a type for every asset class (add the new class here)");
  let dips = 0, swept = 0;
  for (const c of I.CLASS_LIST) {
    const cls = I.assetClass(typeOf[c.key]);
    if (cls.key !== c.key) { dips++; continue; }
    for (const region of Object.keys(I.CONTINENT_LABEL)) {
      let last = 0;
      for (let k = 1; k <= 60; k++) {
        const depth = k / 10, v = I.floodDowntimeDays(depth, cls, I.floodDamageRatio(depth, cls.occ, region));
        swept++;
        if (v < last) dips++;
        last = v;
      }
    }
  }
  eq([dips, swept], [0, I.CLASS_LIST.length * 7 * 60], "flood downtime never falls as depth rises, every class and JRC region, 0.1 to 6 m");
}
// Output recapture (c049): Hazus nets lost output by a share made up later; data centres take none (AFC judgement, 5 Dec 2026),
// every other class keeps its Hazus figure
eq(I.CLASS_LIST.map((c) => [c.key, c.recapture]), [["hotel", 0.6], ["data_centre", 0], ["warehouse", 0.87], ["care_home", 0.6], ["residential", 0], ["industrial", 0.98],
  ["agricultural", 0.75], ["retail", 0.87], ["hospital", 0.6], ["healthcare", 0.6], ["office", 0.9]], "recapture per class: only the data centre changed (0.98 to 0)");
{
  const near = (a, b, tol, msg) => ok(Math.abs(a - b) < tol, `${msg}: got ${a}, want ${b}`);
  // worked example: the six flood depths of c006's example, data centre, North America, no protection, revenue 12,000,000 (P03)
  const depths = [0.3, 0.6, 0.9, 1.2, 1.8, 2.6];
  const fdc = I.floodImpact(depths, { cls: I.assetClass("Data centre"), region: "NA" });
  near(fdc.downtime_days, 245.328, 1e-6, "data centre worked example: flood downtime days a year");
  const flooded = (type, downtime_days) => {
    const scores = { river_flood: {} };
    for (const h of HORIZONS) scores.river_flood[h.id] = { impact: { ead: 0.01, downtime_days } };
    return riskOf({ value: 60000000, revenue: 12000000, ctx: { cls: I.assetClass(type) }, scores }).per;
  };
  const dc = flooded("Data centre", 245.328).today, off = flooded("Office", 245.328).today;
  near(dc.ops_loss_pct, 67.2131506849315, 1e-9, "data centre: operations lost counts every downtime day (245.328 / 365)");
  near(dc.disruption, 8065578.08219178, 1e-6, "data centre: disruption is revenue x operations lost");
  eq([dc.downtime_days, dc.ead_pct, dc.eal], [245.328, 1, 600000], "data centre: downtime days, damage % and expected annual damage");
  near(off.ops_loss_pct, 6.72131506849315, 1e-9, "office with the same downtime: 10% of it counts, as before");
  eq([off.ead_pct, off.eal], [dc.ead_pct, dc.eal], "damage does not depend on recapture");
  eq(flooded("Data centre", 400).today.ops_loss_pct, 100, "operations lost is capped at 100% of a year's revenue");
}
console.log(`ok   impact functions`);

// ---------------------------------------------------------------- screening the sample portfolio (coordinates only, no network)
const env = fakeEnv();
const lines = readFileSync(new URL("../samples/sample-portfolio.csv", import.meta.url), "utf8").trim().split(/\r?\n/);
const H0 = lines[0].split(",");
const rows = lines.slice(1).map((l) => Object.fromEntries(l.split(",").map((v, i) => [H0[i], v])));
const t0 = Date.now();
const run = await screenPortfolio(rows, env, {});
const res = buildResult(run, "2026-12-03");
const ms = Date.now() - t0;
const A = Object.fromEntries(res.full.assets.map((a) => [a.ref, a]));
const sc = (ref, hz, h) => A[ref].scores[hz][h]?.score;
eq(res.full.summary.located, 12, "all 12 sample assets located");
ok(ms < 5000, `screening 12 assets took ${ms} ms`);
// Pinned expectations, checked against the source data on 3 Dec 2026 (see research/RESEARCH.md, sanity checks)
eq(sc("P05", "extreme_heat", "today"), 5, "Phoenix: 60+ days above 35 C today");
eq(sc("P01", "extreme_heat", "today"), 1, "London: no days above 35 C today");
eq(sc("P08", "tropical_cyclone", "today"), 5, "Manila: typhoons Very high");
ok(sc("P03", "tropical_cyclone", "today") >= 4, "Miami: hurricanes High or above");
ok(sc("P04", "tropical_cyclone", "today") >= 4, "Houston: hurricanes High or above");
eq(sc("P01", "tropical_cyclone", "today"), 1, "London: no tropical cyclones");
ok(sc("P12", "coastal_flood", "today") >= 3, "Jakarta Tanjung Priok in the coastal flood area");
ok(sc("P12", "coastal_flood", "ssp585_2050") >= sc("P12", "coastal_flood", "today"), "Jakarta coastal flooding no better in 2050");
ok(sc("P04", "river_flood", "today") >= 3, "Houston ship channel in the river flood area");
ok(sc("P11", "wildfire", "today") >= 3, "Santa Rosa wildfire Medium or above");
for (const a of res.full.assets) {
  for (const z of HAZARDS.filter((x) => x.type === "chronic")) ok(a.scores[z.id].today === null, `${a.name}: chronic ${z.id} has no today score`);
  const T = (h) => a.scores.temperature_rise[h].value;
  ok(T("ssp585_2050") >= T("ssp245_2050") - 0.05, `${a.name}: SSP5-8.5 at least as warm as SSP2-4.5 by 2050`);
  ok(T("ssp245_2050") >= T("ssp245_2030") - 0.05, `${a.name}: 2050 at least as warm as 2030`);
  ok(T("ssp585_2100") >= T("ssp126_2100"), `${a.name}: SSP5-8.5 warmer than SSP1-2.6 by 2100`);
  ok(T("rcp85_2100") >= T("rcp26_2100"), `${a.name}: RCP8.5 warmer than RCP2.6 by 2100 (CMIP5)`);
  ok(a.risk.pv.ssp585.damage_pct_2100 >= a.risk.pv.ssp585.damage_pct_2050, `${a.name}: PV to 2100 at least PV to 2050`);
  const k = a.risk.per.ssp585_2050;
  ok(Math.abs((k.annual_loss ?? 0) - ((k.eal ?? 0) + (k.disruption ?? 0))) <= 2, `${a.name}: annual loss = damage + disruption`);
  // The overall score counts every hazard except the indicator (temperature rise, c042): its maxima, drivers and High count
  for (const h of HORIZONS) {
    const o = a.overall[h.id], counted = HAZARDS.filter((z) => !z.indicator);
    const top = (zs) => { const v = zs.map((z) => a.scores[z.id][h.id]?.score).filter((s) => s != null); return v.length ? Math.max(...v) : null; };
    eq(o.score, top(counted), `${a.name}: overall ${h.id} is the highest score of the hazards that count`);
    eq(o.chronic, top(counted.filter((z) => z.type === "chronic")), `${a.name}: chronic maximum ${h.id} leaves out the indicator`);
    eq(o.acute, top(counted.filter((z) => z.type === "acute")), `${a.name}: acute maximum ${h.id}`);
    eq(o.score, Math.max(o.acute ?? 0, o.chronic ?? 0), `${a.name}: overall ${h.id} is the higher of the acute and chronic maxima`);
    ok(!o.drivers.includes("temperature_rise"), `${a.name}: temperature rise is never a driver of the overall score (${h.id})`);
    eq(o.high_count, counted.filter((z) => (a.scores[z.id][h.id]?.score || 0) >= 4).length, `${a.name}: High count ${h.id} counts only the hazards that count`);
  }
}
const R = (ref, h) => A[ref].risk.per[h];
ok(R("P12", "today").by.coastal_flood.ead_pct > 0, "Jakarta: coastal flood damage today");
ok(R("P12", "ssp585_2050").by.coastal_flood.ead_pct >= R("P12", "today").by.coastal_flood.ead_pct, "Jakarta: coastal damage no lower in 2050");
ok(R("P03", "today").by.tropical_cyclone.ead_pct > 0, "Miami: hurricane damage today");
ok(R("P03", "ssp585_2050").by.tropical_cyclone.ead_pct >= R("P03", "today").by.tropical_cyclone.ead_pct, "Miami: hurricane damage no lower under SSP5-8.5 2050");
ok(R("P05", "today").heat_lost_days > 10, `Phoenix warehouse: working days lost to heat today (${R("P05", "today").heat_lost_days.toFixed(1)})`);
ok(R("P05", "ssp585_2100").heat_lost_days > R("P05", "today").heat_lost_days, "Phoenix: more heat days lost by 2100 under SSP5-8.5");
ok(R("P01", "today").heat_lost_days < 0.5, "London office: almost no heat days lost");
// P03 Miami is the one data centre in the sample portfolio: no recapture (c049). The identity reads the engine objects, whose
// figures are not rounded (the slimmed result keeps 4 significant figures); 0.4 is VAR.heatLabourShare.
{
  const P03 = run.assets.find((a) => a.ref === "P03");
  eq(P03.ctx.cls.key, "data_centre", "P03 Miami is screened as a data centre");
  let gap = 0;
  for (const h of HORIZONS) {
    const k = P03.risk.per[h.id];
    gap = Math.max(gap, Math.abs(k.ops_loss_pct - Math.min(100, (k.downtime_days / 365 + (k.heat_lost_days / 250) * 0.4) * 100)));
  }
  ok(gap < 1e-9, `P03: operations lost = (downtime days / 365 + heat days lost / 250 x 0.4) x 100 in every view, no recapture (largest gap ${gap})`);
  ok(R("P03", "today").downtime_days > 0, "P03 has downtime today (its cyclone damage is above zero), so the checks on it mean something");
  const rt = R("P03", "today");
  ok(rt.ops_loss_pct - (rt.heat_lost_days / 250) * 40 > (rt.downtime_days / 365) * 100 * 0.5, "P03: the downtime part of operations lost is far above the 2% share it counted at 98% recapture (a sanity check on the slimmed result)");
  // the same asset as version 2.0 screened it (recapture 0.98): the downtime part rises by 1 / (1 - 0.98) = 50, nothing else moves
  const old = riskOf({ ...P03, ctx: { ...P03.ctx, cls: { ...P03.ctx.cls, recapture: 0.98 } } });
  for (const v of ["today", "ssp585_2050"]) {
    const a = P03.risk.per[v], b = old.per[v], heat = (a.heat_lost_days / 250) * 40;
    ok(a.ops_loss_pct < 100 && b.ops_loss_pct < 100, `P03 ${v}: neither figure reaches the cap of 100`);
    ok(Math.abs((a.ops_loss_pct - heat) / (b.ops_loss_pct - heat) - 50) < 1e-6, `P03 ${v}: the downtime part of operations lost is 50 times the 98% recapture figure`);
    eq([a.ead_pct, a.downtime_days, a.heat_lost_days, a.eal], [b.ead_pct, b.downtime_days, b.heat_lost_days, b.eal], `P03 ${v}: damage, downtime days and heat days lost do not change`);
    console.log(`     c049 P03 ${v}: ops_loss_pct ${b.ops_loss_pct.toPrecision(6)} -> ${a.ops_loss_pct.toPrecision(6)} (x ${(a.ops_loss_pct / b.ops_loss_pct).toFixed(3)}), disruption ${Math.round(b.disruption)} -> ${Math.round(a.disruption)}, pv.ssp585.value_2050 ${Math.round(old.pv.ssp585.value_2050)} -> ${Math.round(P03.risk.pv.ssp585.value_2050)} (x ${(P03.risk.pv.ssp585.value_2050 / old.pv.ssp585.value_2050).toFixed(3)})`);
  }
}
ok(A.P01.region.river_protection >= 1000, "London: Thames protection 1 in 1000 years or more (FLOPROS)");
ok(A.P01.scores.river_flood.today.impact.ead <= (A.P01.scores.river_flood.today.impact.ead_unprotected ?? A.P01.scores.river_flood.today.impact.ead), "London: protected river damage no higher than unprotected");
ok(res.full.summary.pv.ssp585.value_2050 > res.full.summary.pv.ssp126.value_2050 * 0.9, "portfolio PV to 2050: SSP5-8.5 not far below SSP1-2.6");
ok(HORIZONS.length === 19 && A.P05.scores.extreme_heat.rcp85_2100 && A.P05.scores.extreme_heat.rcp85_2100.notes, "RCP views exist and flag SSP stand-ins");
ok(res.text.includes("Screened 12 assets") && res.text.includes("indicative"), "model text");
ok(JSON.stringify(res.compact).length < 20000, `compact result for the model is small (${JSON.stringify(res.compact).length} chars)`);
console.log(`ok   screening: 12 assets in ${ms} ms; ${res.full.summary.by_horizon["ssp585_2050"].high_or_above} High or above in 2050 SSP5-8.5; expected damage ${Math.round(res.full.summary.by_horizon.ssp585_2050.eal).toLocaleString("en-GB")} a year`);

// ---------------------------------------------------------------- value at risk: the climate change part, the undiscounted sums and the 1-in-100 event damage
// On the unslimmed risk of each located asset (`run`, from riskOf); the full result (`res.full`) is slimmed to 4 significant figures,
// so there it is presence and a relative tolerance of 1e-3.
const rel = (x, y, tol) => Math.abs(x - y) <= tol * Math.max(1, Math.abs(y));
{
  const { riskOf, summarise } = await import("../src/screen.js");
  const TAIL3 = ["river_flood", "coastal_flood", "tropical_cyclone"];
  // present value of 1 a year to 2050 (25 terms) and to 2100 (75 terms) on the Green Book schedule, from climate_calc.py
  const F = { 2050: 17.93554212201636, 2100: 31.519676400190036 };
  const bad = { tail: [], hazard: [], damage: [], money: [], order: [] };
  for (const a of run.located) {
    for (const h of HORIZONS) {
      const k = a.risk.per[h.id];
      const worst = Math.max(0, ...TAIL3.map((z) => k.by[z]?.dr100_pct ?? 0));
      if (!(k.tail_100_pct >= 0 && k.tail_100_pct <= 100 && rel(k.tail_100_pct, worst, 1e-9))) bad.tail.push(`${a.ref} ${h.id}: ${k.tail_100_pct} vs worst ${worst}`);
      if (!(k.tail_100_hazard === null ? k.tail_100_pct === 0 : TAIL3.includes(k.tail_100_hazard) && rel(k.by[k.tail_100_hazard].dr100_pct, k.tail_100_pct, 1e-9))) bad.hazard.push(`${a.ref} ${h.id}: ${k.tail_100_hazard}`);
      if (!(a.value ? rel(k.tail_100_loss, a.value * k.tail_100_pct / 100, 1e-9) : k.tail_100_loss === null)) bad.tail.push(`${a.ref} ${h.id}: loss ${k.tail_100_loss}`);
    }
    const today = a.risk.per.today;
    for (const [key, p] of Object.entries(a.risk.pv)) for (const H of [2050, 2100]) {
      const base = Math.min(100, today.ead_pct * F[H]), opsBase = today.ops_loss_pct * F[H];   // today's loss held flat, discounted
      const d = p[`damage_pct_${H}`];
      if (!rel(d, base + p[`climate_pct_${H}`], 1e-9)) bad.damage.push(`${a.ref} ${key} ${H}: total ${d}, flat ${base}, climate change ${p[`climate_pct_${H}`]}`);
      if (!(p[`undiscounted_pct_${H}`] >= d)) bad.order.push(`${a.ref} ${key} ${H}: pct`);
      const v = p[`value_${H}`];
      if (v != null) {
        if (!rel(v - p[`climate_value_${H}`], (a.value || 0) * base / 100 + (a.revenue || 0) * opsBase / 100, 1e-9)) bad.money.push(`${a.ref} ${key} ${H}`);
        if (!(p[`undiscounted_value_${H}`] >= v)) bad.order.push(`${a.ref} ${key} ${H}: value`);
      }
    }
  }
  eq(bad, { tail: [], hazard: [], damage: [], money: [], order: [] },
    "sample portfolio: 1-in-100 event damage is the worst of the three hazards, the total is the flat baseline plus the climate change part (damage and money), and undiscounted is at least discounted");
  // portfolio sums are the sums over assets
  const sums = summarise(run.assets).pv;
  let sumOk = 0, sumBad = [];
  for (const [key, p] of Object.entries(sums)) for (const f of ["climate_value_2050", "climate_value_2100", "undiscounted_value_2050", "undiscounted_value_2100"]) {
    const want = run.located.reduce((t, a) => t + a.risk.pv[key][f], 0);
    if (rel(p[f], want, 1e-9) && rel(res.full.summary.pv[key][f], want, 1e-3)) sumOk++; else sumBad.push(`${key} ${f}`);
  }
  eq([sumOk, sumBad], [24, []], "summary.pv: the climate change and undiscounted values are the sums over the located assets");

  // the full result (slimmed): the new fields are present and match the unslimmed ones
  const NEW_PV = ["climate_pct_2050", "climate_pct_2100", "climate_value_2050", "climate_value_2100", "undiscounted_pct_2050", "undiscounted_pct_2100", "undiscounted_value_2050", "undiscounted_value_2100"];
  const missing = [];
  for (const u of run.located) {
    const fa = A[u.ref];
    for (const [key, p] of Object.entries(u.risk.pv)) for (const f of NEW_PV) if (!(typeof fa.risk.pv[key][f] === "number" && rel(fa.risk.pv[key][f], p[f], 1e-3))) missing.push(`${u.ref} ${key} ${f}`);
    for (const h of HORIZONS) for (const f of ["tail_100_pct", "tail_100_hazard", "tail_100_loss"]) {
      const want = u.risk.per[h.id][f], got = fa.risk.per[h.id][f];
      if (!(f in fa.risk.per[h.id]) || (typeof want === "number" ? !rel(got, want, 1e-3) : got !== want)) missing.push(`${u.ref} ${h.id} ${f}`);
    }
  }
  eq(missing, [], "full result: every asset has the eight new present value fields and the three tail_100 fields in every view");
  ok(A.P03.risk.per.today.tail_100_pct > 0 && A.P03.risk.per.today.by.tropical_cyclone.dr100_pct > 0 && !("dr100_pct" in (A.P12.risk.per.today.by.wildfire || {})),
    "full result: Miami has a 1-in-100 event damage and cyclone dr100_pct today (kept by slimRisk); wildfire has no dr100_pct");
  let big = null;
  for (const a of run.located.filter((x) => x.value)) if (a.risk.per.today.tail_100_loss > (big ? big.risk.per.today.tail_100_loss : 0)) big = a;
  const tl = res.full.summary.by_horizon.today.tail_largest;
  ok(big && tl && tl.name === big.name && rel(tl.loss, big.risk.per.today.tail_100_loss, 1e-3) && tl.hazard === big.risk.per.today.tail_100_hazard && rel(tl.pct, big.risk.per.today.tail_100_pct, 1e-3),
    `summary.by_horizon.today.tail_largest is the valued asset with the largest 1-in-100 event damage (${tl && tl.name})`);
  ok(typeof res.compact.summary.present_value_of_losses.ssp585.climate_change_to_2050 === "number" && typeof res.compact.summary.present_value_of_losses.rcp85.climate_change_to_2100 === "number",
    "compact result: the climate change part to 2050 and 2100 for each scenario");

  // an asset built by hand: the worst hazard and not the sum, a negative climate change part, no value
  const hand = (value) => ({ value, revenue: value ? 2e5 : null, ctx: { cls: I.assetClass("Office") }, scores: {
    river_flood: { today: { impact: { ead: 0.01, downtime_days: 2, days_affected: 1, dr100: 0.4 } } },
    coastal_flood: { today: { impact: { ead: 0.002, downtime_days: 0, days_affected: 0, dr100: 0.1 } } },
    tropical_cyclone: { today: { impact: { ead: 0.004, downtime_days: 1, days_affected: 0, dr100: 0.3 } } },
    wildfire: { today: { impact: { ead: 0.001, downtime_days: 0, days_affected: 0 } } } } });
  const hr = riskOf(hand(1e6));
  ok(near(hr.per.today.tail_100_pct, 40, 1e-9) && hr.per.today.tail_100_hazard === "river_flood" && near(hr.per.today.tail_100_loss, 4e5, 1e-6) && near(hr.per.today.by.river_flood.dr100_pct, 40, 1e-9) && !("dr100_pct" in hr.per.today.by.wildfire),
    `1-in-100 event damage of 0.4, 0.1 and 0.3 is the worst, 40%, not the sum: ${hr.per.today.tail_100_pct} ${hr.per.today.tail_100_hazard} ${hr.per.today.tail_100_loss}`);
  ok(hr.per.ssp585_2050.tail_100_pct === 0 && hr.per.ssp585_2050.tail_100_hazard === null, "no hazard with a 1-in-100 event damage: 0 and no hazard named");
  eq(riskOf(hand(null)).per.today.tail_100_loss, null, "1-in-100 event loss is null with no value");
  // today's loss 1.7% falls to 0 by 2030 and stays there, so the present value is below today's loss held flat: a negative climate change part
  const loss = [1.7, 1.275, 0.85, 0.425], dmg = loss.reduce((t, v, i) => t + v / 1.03 ** i, 0), opsToday = hr.per.today.ops_loss_pct;
  const ops = [1, 0.75, 0.5, 0.25].reduce((t, v, i) => t + opsToday * v / 1.03 ** i, 0);
  ok(near(hr.pv.ssp585.damage_pct_2050, dmg, 1e-9) && near(hr.pv.ssp585.climate_pct_2050, dmg - 1.7 * F[2050], 1e-9) && hr.pv.ssp585.climate_pct_2050 < 0,
    `climate change part can be negative: ${hr.pv.ssp585.climate_pct_2050} (${dmg} less ${1.7 * F[2050]})`);
  ok(rel(hr.pv.ssp585.climate_value_2050, 1e6 * (dmg - 1.7 * F[2050]) / 100 + 2e5 * (ops - opsToday * F[2050]) / 100, 1e-9) && hr.pv.ssp585.climate_value_2050 < 0, "climate change part in money: damage and operations lost, signed");
  ok(near(hr.pv.ssp585.undiscounted_pct_2050, 1.7 + 1.275 + 0.85 + 0.425, 1e-9) && near(hr.pv.ssp585.undiscounted_pct_2100, 1.7 + 1.275 + 0.85 + 0.425, 1e-9), "undiscounted damage adds the unrounded annual losses");
  eq([riskOf(hand(null)).pv.ssp585.value_2050, riskOf(hand(null)).pv.ssp585.climate_value_2050, riskOf(hand(null)).pv.ssp585.undiscounted_value_2100], [null, null, null], "no value and no revenue: value, climate change and undiscounted values are null");
}
console.log(`ok   value at risk: climate change part, undiscounted sums and 1-in-100 event damage`);

// ---------------------------------------------------------------- the overall score leaves out temperature rise (c042)
// Temperature rise is an indicator: scored and shown, not counted in the overall score (AFC's choice, decided on 8 December
// 2026). No hazard score or impact changes, so "before" is the overall() of main before c042 (copied here) run on the same scores.
// Sea level rise has been an indicator too since c243 (test/unit/c243-sea-level-indicator.test.mjs), so this block sets its
// "after" from a copy that leaves out temperature rise only: c042's published count and table stay as they were.
const { summarise } = await import("../src/screen.js");
const { overall } = await import("../src/hazards.js");
const overallBefore = (scores) => {
  const res = {};
  const maxOf = (h, type) => {
    let best = null; const drivers = [];
    for (const hz of HAZARDS) {
      if (type && hz.type !== type) continue;
      const s = scores[hz.id]?.[h.id]?.score;
      if (s == null) continue;
      if (best == null || s > best) { best = s; drivers.length = 0; }
      if (s === best) drivers.push(hz.id);
    }
    return { best, drivers };
  };
  for (const h of HORIZONS) {
    const all = maxOf(h), acute = maxOf(h, "acute"), chronic = maxOf(h, "chronic");
    res[h.id] = { score: all.best, drivers: all.best >= 3 ? all.drivers : [], acute: acute.best, chronic: chronic.best,
      high_count: HAZARDS.filter((hz) => (scores[hz.id]?.[h.id]?.score || 0) >= 4).length };
  }
  for (const h of HORIZONS) if (h.family) res[h.id].worse_than_today = (res[h.id].acute || 0) > (res.today.acute || 0);
  return res;
};
// overall() as c042 left it: the same rules as overallBefore, on the scores with temperature rise taken out.
const overallC042 = (scores) => overallBefore({ ...scores, temperature_rise: {} });
{
  const t0 = passed, V = "ssp585_2100";
  // 1. overall() on hand-built scores: one view, a hazard not given has no score unless `rest` is set
  const mk = (given, rest = null) => Object.fromEntries(HAZARDS.map((z) => { const s = given[z.id] ?? rest; return [z.id, s == null ? {} : { [V]: { score: s } }]; }));
  const shape = (o) => [o.score, o.drivers, o.acute, o.chronic, o.high_count];
  eq(shape(overall(mk({ temperature_rise: 5, river_flood: 2, extreme_heat: 3, drought: 4 }))[V]), [4, ["drought"], 3, 4, 1], "overall: temperature rise 5 does not set the score");
  eq(shape(overall(mk({ temperature_rise: 5, extreme_heat: 2, drought: 2 }, 1))[V]), [2, [], 2, 2, 0], "overall: temperature rise 5 over a Low asset leaves it Low, with no drivers");
  eq(shape(overall(mk({ temperature_rise: 5, extreme_heat: 5 }))[V]), [5, ["extreme_heat"], 5, null, 1], "overall: heat 5 sets the score and the drivers, temperature rise is neither");
  eq(shape(overall(mk({ temperature_rise: 4, extreme_heat: 4, drought: 1 }))[V]), [4, ["extreme_heat"], 4, 1, 1], "overall: temperature rise 4 beside heat 4 is not a driver and not in the High count");
  for (const given of [{}, { river_flood: 1 }, { extreme_heat: 3, drought: 3, wildfire: 2 }]) {
    eq(overall(mk(given)), overallBefore(mk(given)), `overall: with no temperature rise score the result is as before (${JSON.stringify(given)})`);
  }
  // With a sea level rise score it is not as before (c243): river 5 sets it, and sea level 4 is not in the High count of 3.
  const withSea = overall(mk({ river_flood: 5, coastal_flood: 4, drought: 4, sea_level_rise: 4, precipitation_change: 2 }))[V];
  eq([...shape(withSea), withSea.worse_than_today], [5, ["river_flood"], 5, 4, 3, true], "overall: sea level rise 4 beside river 5, coastal 4 and drought 4 is not in the High count");

  // 3. exactly two indicators (temperature rise, and sea level rise since c243), in the full result and in the card's own hazard list
  eq(HAZARDS.filter((z) => z.indicator).map((z) => z.id), ["temperature_rise", "sea_level_rise"], "exactly two indicator hazards: temperature rise and sea level rise");
  ok(["temperature_rise", "sea_level_rise"].every((id) => res.full.hazards.find((z) => z.id === id).indicator === true), "the full result carries indicator on both");
  const cfgText = appHtml("https://x").match(/window\.__AFC__ = (\{[^\n]*\});/);
  ok(cfgText, "the card's config is on one line");
  const cardHazards = cfgText ? JSON.parse(cfgText[1]).hazards : [];
  eq(cardHazards.filter((z) => z.indicator).map((z) => z.id), ["temperature_rise", "sea_level_rise"], "the card's hazard list carries indicator on temperature rise and sea level rise only");
  ok(cardHazards.length === HAZARDS.length && cardHazards.every((z) => z.indicator === undefined || z.indicator === true), "the card's hazard list: indicator is true or absent");

  // 4. nothing else moves: the acute maximum, "worse than today" and today's overall are as before, and the score
  // changes only where temperature rise is strictly above every other hazard
  const flat = HAZARDS.filter((z) => z.id !== "temperature_rise");
  const moved = [], kept = { only: 0, views: 0 };
  for (const a of run.assets.filter((x) => x.location)) {
    const b = overallBefore(a.scores), after = overallC042(a.scores);
    for (const h of HORIZONS) {
      const o = after[h.id], p = b[h.id], tr = a.scores.temperature_rise[h.id]?.score ?? null;
      const rest = Math.max(...flat.map((z) => a.scores[z.id][h.id]?.score || 0));
      kept.views++;
      if (h.id === "today") eq(o, p, `${a.ref}: today's overall is as before`);
      else eq([o.acute, o.worse_than_today], [p.acute, p.worse_than_today], `${a.ref}: ${h.id} acute maximum and "worse than today" are as before`);
      if (tr != null && tr > rest) { kept.only++; ok(o.score === rest && o.score < p.score, `${a.ref}: ${h.id} temperature rise is the only top score, so the overall falls to ${rest}`); }
      else ok(o.score === p.score, `${a.ref}: ${h.id} temperature rise is not the only top score, so the overall is as before`);
      if (o.score !== p.score) moved.push({ ref: a.ref, h: h.id, from: p.score, to: o.score, drivers: o.drivers.map((d) => HAZARDS.find((z) => z.id === d).short) });
    }
  }
  eq(moved.length, kept.only, "every site-view where temperature rise is the only top score moves, and no other");

  // 4b. the public sentence (pages.js, METHODOLOGY section 5, CHANGELOG): at 2100 under SSP5-8.5 warming put all 12 sample sites in
  // its top band (the score is 5 from 2.5 C), and ran from 3.1 to 5.1 C. `value` is rounded to 0.1 C (hazards.js r1).
  const located = run.assets.filter((x) => x.location);
  const warm2100 = located.map((a) => ({ ref: a.ref, score: a.scores.temperature_rise[V]?.score ?? null, dT: a.scores.temperature_rise[V]?.value ?? null }));
  eq(warm2100.map((x) => x.score), Array(12).fill(5), "temperature rise scores 5 at every one of the 12 sample sites at 2100 SSP5-8.5");
  const byDT = [...warm2100].sort((x, y) => x.dT - y.dT);
  eq([byDT[0].dT, byDT.at(-1).dT], [3.1, 5.1], "temperature rise at 2100 SSP5-8.5 runs from +3.1 C to +5.1 C over the 12 sample sites, as METHODOLOGY section 5 and the CHANGELOG say");
  console.log(`     c042 temperature rise at 2100 SSP5-8.5: lowest +${byDT[0].dT} C (${byDT[0].ref}), highest +${byDT.at(-1).dT} C (${byDT.at(-1).ref}); score 5 at ${warm2100.filter((x) => x.score === 5).length} of ${warm2100.length} sites`);
  // Where warming scores 4 or 5: the highest score of the hazards other than river flood and temperature rise, at its lowest. River
  // flood is left out because the 90 m river maps (not in the test tiles) can change a site's river flood score.
  const floor = { n: 0, lowest: null, under3: [] }, worst = { fall: 0, at: "none" };
  for (const a of located) {
    for (const h of HORIZONS) {
      const tr = a.scores.temperature_rise[h.id]?.score ?? null;
      if (tr == null) continue;
      const other = Math.max(...flat.filter((z) => z.id !== "river_flood").map((z) => a.scores[z.id][h.id]?.score || 0));
      // the largest fall a site-view could make if its river flood score were 1: only where temperature rise tops the other hazards
      if (tr > other && (tr - other) / tr > worst.fall) { worst.fall = (tr - other) / tr; worst.at = `${a.ref} ${h.id}, ${tr} to ${other}`; }
      if (tr < 4) continue;
      floor.n++;
      if (floor.lowest == null || other < floor.lowest.score) floor.lowest = { score: other, ref: a.ref, h: h.id };
      if (other < 3) floor.under3.push(`${a.ref} ${h.id} ${other}`);
    }
  }
  console.log(`     c042 over the ${floor.n} site-views where temperature rise scores 4 or 5, the lowest "highest score other than river flood and temperature rise" is ${floor.lowest.score} (first at ${floor.lowest.ref} ${floor.lowest.h}); under 3: ${floor.under3.join(", ") || "none"}`);
  console.log(`     c042 if river flood scored 1 everywhere, the largest fall of any site-view where temperature rise tops the other hazards would be ${Math.round(100 * worst.fall)}% (${worst.at})`);

  // 5. the table for Nick: every overall score before and after, and the portfolio
  const group = (s) => `${s[0]} ${s.slice(1, 4)} ${s.slice(4, 7)} ${s.slice(7, 10)} ${s.slice(10, 13)} ${s.slice(13, 16)} ${s.slice(16, 19)}`;
  const largest = moved.reduce((m, x) => ((x.from - x.to) / x.from > (m.from - m.to) / m.from ? x : m), { ref: "none", h: "-", from: 1, to: 1 });
  console.log(`     c042 overall score, before -> after: today, then 2030 2050 2100 for SSP1-2.6, SSP2-4.5, SSP5-8.5, RCP2.6, RCP4.5, RCP8.5`);
  for (const a of run.assets.filter((x) => x.location)) {
    const digits = (o) => HORIZONS.map((h) => o[h.id].score).join("");
    console.log(`     c042 ${a.ref} ${group(digits(overallBefore(a.scores)))} -> ${group(digits(overallC042(a.scores)))}`);
  }
  console.log(`     c042 ${moved.length} of ${kept.views} site-views move; the largest move is ${largest.ref} ${largest.h}, ${largest.from} to ${largest.to} (${Math.round(100 * (largest.from - largest.to) / largest.from)}%)`);
  for (const ref of [...new Set(moved.map((x) => x.ref))]) {
    console.log(`     c042 ${ref} after: ` + moved.filter((x) => x.ref === ref).map((x) => `${x.h} ${x.from}>${x.to} [${x.drivers.join(", ") || "none above Low"}]`).join("; "));
  }
  const withOverall = (rule) => run.assets.map((a) => (a.location ? { ...a, overall: rule(a.scores) } : a));
  const sBefore = summarise(withOverall(overallBefore)), sAfter = summarise(withOverall(overallC042));
  for (const h of HORIZONS) {
    const x = sBefore.by_horizon[h.id], y = sAfter.by_horizon[h.id];
    ok(y.high_or_above <= x.high_or_above && y.counts.reduce((s, n) => s + n, 0) === x.counts.reduce((s, n) => s + n, 0), `portfolio ${h.id}: High or above can only fall and every asset is still counted`);
    console.log(`     c042 ${h.id}: Very high to Very low ${x.counts.slice(1).reverse().join("-")} -> ${y.counts.slice(1).reverse().join("-")}; value at High or above ${x.high_value_share}% -> ${y.high_value_share}%`);
  }
  console.log(`ok   overall score leaves out temperature rise (c042): ${passed - t0} checks, ${moved.length} of ${kept.views} site-views move`);
}

// an asset at sea, and one with nothing to locate (no network used: both fail before any address search)
const odd = await screenPortfolio([{ name: "Mid-Atlantic", latitude: 30, longitude: -40 }, { name: "Nowhere" }], env, {});
eq(odd.assets.map((a) => !!a.problem), [true, true], "assets at sea or without a location are reported, not scored");

// ---------------------------------------------------------------- coastal chain at the sample's coastal sites (c010)
// The Miami-Dade and Harris coastal benchmark cases return exactly 0 (Climate/validation/coastal-flood-zero-at-us-sample-sites.md).
// This prints every step of the coastal chain at six sample sites: the raw depths at the cell, the FLOPROS standard, damage
// with and without it, the scores, the nearby maxima and the local sea level. It asserts only what the code guarantees, so
// no depth, score or damage value is pinned. Engine objects come from run.assets: the slimmed result drops `protection`,
// equal or zero `ead_unprotected` and any hazard with no damage (screen.js slimScores and slimRisk).
{
  const RA = Object.fromEntries(run.assets.map((a) => [a.ref, a]));
  const reader = new Reader(env);
  const g = GRIDS.flood, I100 = I.FLOOD_RPS.indexOf(100), VIEWS = ["today", "ssp245_2030", "ssp245_2050"];
  const before = passed;
  const layerOf = (hid) => viewOf(HORIZONS.find((h) => h.id === hid)).flood;
  const d2 = (x) => (x == null ? "sea" : x.toFixed(2));                                              // null is sea or no data
  const sig = (x) => (x == null ? "n/a" : x === 0 ? "0" : x.toPrecision(4));
  const step100 = (x, y) => (x == null || y == null ? null : Math.round((x - y) * 10) / 10);         // depths are whole decimetres
  const diag = (d) => (d.some((x) => x === null) ? "sea" : d.every((x) => x === 0) ? "dry" : "wet");
  const rising = (d) => d.every((x, i) => i === 0 || (x ?? 0) >= (d[i - 1] ?? 0));                   // null read as 0, as the engine does
  for (const ref of ["P02", "P03", "P04", "P06", "P09", "P12"]) {
    const a = RA[ref], { latitude: lat, longitude: lon } = a.location;
    const cell = Reader.cell(g, lat, lon), ty = Math.floor(cell.r / g.tile), tx = Math.floor(cell.c / g.tile);
    const [pt, n1, n12, clim] = await Promise.all([reader.floodPoint(lat, lon), reader.floodAround(lat, lon, 1), reader.floodAround(lat, lon, 12), reader.point("clim", lat, lon)]);
    const S = a.ctx.protCoast, qual = S <= 2 || I.FLOOD_RPS.includes(S) || S >= 1000;                // when ead <= ead_unprotected is guaranteed
    ok((await reader.floodTile("c", ty, tx)) !== null, `${ref}: coastal tile c/${ty}-${tx} is present (a missing tile reads as dry everywhere)`);
    console.log(`     c010 ${ref} ${a.name} (${lat}, ${lon}) cell ${cell.r},${cell.c} tile c/${ty}-${tx} S=${S} prot_coast=${clim.prot_coast}`);
    const hist = layerOf("today"), Dh = diag(pt.c[hist]);
    for (const hid of VIEWS) {
      const L = layerOf(hid), dd = pt.c[L], D = diag(dd);
      let step = "";
      if (L !== hist) {
        const m = a.scores.sea_level_rise[hid]?.msl_m ?? null, delta = step100(pt.c[L][I100], pt.c[hist][I100]);
        const E = Dh === "wet" && D === "wet" ? (m == null ? "n/a" : (delta - m).toFixed(2)) : Dh === "dry" && D === "wet" ? "dry to wet" : "n/a";
        step = `  Δ100=${delta == null ? "n/a" : delta.toFixed(2)}  msl=${m ?? "n/a"}  E=${E}${hid === "ssp245_2030" && delta != null && delta >= 0.5 ? "  large step" : ""}`;
      }
      console.log(`       ${L.padEnd(7)} d(${I.FLOOD_RPS.join(",")}) = ${dd.map(d2).join(",")} D=${D}${rising(dd) ? "" : " non-monotone"}${step}`);
    }
    console.log(`       d100 by layer: ${g.layers.map((L) => `${L}=${d2(pt.c[L][I100])}`).join(" ")}`);
    const near = (n) => VIEWS.map((v) => `${layerOf(v)}=${d2(n[`coast_${layerOf(v)}`])}`).join(" ");
    console.log(`       near1 (3x3 cells): ${near(n1)}; near12 (25x25 cells): ${near(n12)}`);
    for (const hid of VIEWS) {
      const sc = a.scores.coastal_flood[hid], im = sc.impact, pct = a.risk.per[hid].by.coastal_flood?.ead_pct, sl = a.scores.sea_level_rise[hid];
      const flags = [!qual ? "S between mapped periods" : "", im.ead > im.ead_unprotected + 1e-12 ? "protected above unprotected" : ""].filter(Boolean);
      console.log(`       ${hid}: coastal ${sc.score} (${sc.value} m) ead_pct=${sig(pct)} ead=${sig(im.ead)} ead_unprotected=${sig(im.ead_unprotected)}` +
        `${im.ead_unprotected > 0 ? ` kept=${(im.ead / im.ead_unprotected).toFixed(3)}` : ""} protection=${im.protection}` +
        `${sl ? `; sea level ${sl.score} (${sl.value} m, msl ${sl.msl_m ?? "n/a"})` : ""}${flags.length ? "  " + flags.join(", ") : ""}`);
    }
    for (const h of HORIZONS) {
      const dd = pt.c[viewOf(h).flood], allDry = dd.every((x) => x === null || x === 0), im = a.scores.coastal_flood[h.id].impact;
      if (rising(dd)) ok((im.ead === 0) === allDry, `${ref} ${h.id}: ead is 0 exactly when every coastal depth is 0 or sea (depths ${dd}, ead ${im.ead})`);
      else ok(!allDry || im.ead === 0, `${ref} ${h.id}: all coastal depths 0 or sea gives ead 0 (depths ${dd}, ead ${im.ead})`);
      if (qual) ok(im.ead <= im.ead_unprotected + 1e-12, `${ref} ${h.id}: protected damage ${im.ead} is no higher than unprotected ${im.ead_unprotected} (S ${S})`);
    }
  }
  console.log(`ok   coastal chain at six sample sites (c010): ${passed - before} checks, nothing pinned`);
}

// ---------------------------------------------------------------- exports
const csv = toCsv(res.full, "https://example");
const csvLines = csv.split("\r\n");
ok(csvLines[0].includes("Overall score") && csvLines[0].includes("River flood score") && csvLines[0].includes("PV of losses to 2100"), "CSV header");
eq(csvLines.filter((l) => /^P\d\d,/.test(l)).length, 12 * HORIZONS.length, "CSV has a row per asset and view");
ok(toCsv({ ...res.full, assets: [{ ...res.full.assets[0], name: "=HYPERLINK(\"x\")" }] }).includes(`"'=HYPERLINK(""x"")"`), "CSV neutralises formulas");
const xlsx = await toXlsx(res.full, "https://example");
const unz = (buf) => {
  const b = Buffer.from(buf), files = {};
  let eo = b.length - 22; while (b.readUInt32LE(eo) !== 0x06054b50) eo--;
  let off = b.readUInt32LE(eo + 16);
  for (let k = 0; k < b.readUInt16LE(eo + 10); k++) {
    const m = b.readUInt16LE(off + 10), cs = b.readUInt32LE(off + 20), nl = b.readUInt16LE(off + 28), lo = b.readUInt32LE(off + 42);
    const name = b.toString("utf8", off + 46, off + 46 + nl);
    const ds = lo + 30 + b.readUInt16LE(lo + 26) + b.readUInt16LE(lo + 28);
    const data = b.subarray(ds, ds + cs);
    files[name] = (m === 8 ? inflateRawSync(data) : data).toString("utf8");
    off += 46 + nl + b.readUInt16LE(off + 30) + b.readUInt16LE(off + 32);
  }
  return files;
};
const xf = unz(xlsx);
ok(xf["[Content_Types].xml"] && ["Summary", "Scores", "Impacts", "Value at risk", "Method"].every((n) => xf["xl/workbook.xml"].includes(`name="${n}"`)), "xlsx workbook with Summary, Scores, Impacts, Value at risk and Method sheets");
ok((xf["xl/worksheets/sheet2.xml"].match(/<row /g) || []).length === 1 + 12 * HORIZONS.length, "xlsx Scores sheet: header + a row per asset and view");
ok((xf["xl/worksheets/sheet4.xml"].match(/<row /g) || []).length === 13, "xlsx Value at risk sheet: header + 12 rows");
ok(!/<c [^>]*t="inlineStr"[^>]*><is><t[^>]*>[^<]*[<&][^<]*<\/t>/.test(xf["xl/worksheets/sheet3.xml"]), "xlsx text escaped");
ok(["Hospital", "COM6", "Clinic and medical office", "COM7", "Care and nursing home", "RES6"].every((t) => new RegExp(`<t[^>]*>${t}</t>`).test(xf["xl/worksheets/sheet5.xml"])) && !/<t[^>]*>Healthcare<\/t>/.test(xf["xl/worksheets/sheet5.xml"]),
  "xlsx Method sheet lists Hospital (COM6), Clinic and medical office (COM7) and Care and nursing home (RES6)");
{
  // residential also prints 0%, so the four cells must sit in the one row (c049)
  const rowOf = (label) => (xf["xl/worksheets/sheet5.xml"].match(/<row [^>]*>[\s\S]*?<\/row>/g) || []).find((r) => new RegExp(`<t[^>]*>${label}</t>`).test(r)) || "";
  const dcRow = rowOf("Data centre");
  ok(["Data centre", "IND5", "Industrial", "0%"].every((t) => new RegExp(`<t[^>]*>${t}</t>`).test(dcRow)) && !dcRow.includes("98%"),
    "xlsx Method sheet: the data centre row reads IND5, Industrial, 0%");
  // c036 merged the Method sheet's paragraphs over A to F, so the sentence is now in one merged range, not an unmerged cell
  const dcAt = xf["xl/worksheets/sheet5.xml"].match(/<c r="A(\d+)"[^>]*><is><t[^>]*>Data centres take no recapture \(0%\)\. This is AFC's judgement, decided on 5 December 2026, not a Hazus figure[^<]*<\/t>/)?.[1];
  eq([...xf["xl/worksheets/sheet5.xml"].matchAll(/<mergeCell ref="[A-Z]+(\d+):[A-Z]+(\d+)"\/>/g)].filter((m) => Number(m[1]) <= Number(dcAt) && Number(dcAt) <= Number(m[2])).map((m) => m[0]),
    [`<mergeCell ref="A${dcAt}:F${dcAt}"/>`], "xlsx Method sheet: one paragraph, in one merged range, says the data centre figure is AFC's judgement");
}
const pdf = await buildPdf({ result: res.full, image: null, reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: "https://example" });
ok(Buffer.from(pdf.slice(0, 5)).toString() === "%PDF-" && pdf.length > 5000, `PDF built (${pdf.length} bytes)`);
// value at risk in the files and text: the climate change part, the undiscounted sums, the 1-in-100 event damage, the Green Book rate (item c015)
{
  const { summarise } = await import("../src/screen.js");
  const { reportText } = await import("../src/text.js");
  const rowsOf = (xml) => [...xml.matchAll(/<row r="(\d+)">([^]*?)<\/row>/g)].map((m) => ({ n: Number(m[1]), xml: m[2] }));
  const cells = (r) => (r.xml.match(/<c /g) || []).length;
  const escXml = (s) => s.replace(/&/g, "&amp;");
  ok(csvLines[0].includes("Damage % in a 1-in-100 event after flood protection (worst of flood and cyclone)")
    && csvLines[0].endsWith('PV of losses to 2100,"Of which climate change, PV to 2050","Of which climate change, PV to 2100",Undiscounted losses to 2050,Undiscounted losses to 2100,"Damage % in a 1-in-200 event after flood protection, to two significant figures (worst of flood and cyclone; one event at this asset; 0 can mean a dry flood map, or defences to 1 in 200 years or more)",Notes'),
    "CSV header: the damage in a 1-in-100 event column, and four columns for the climate change part and the undiscounted sums, then the 1-in-200 event damage, before Notes");
  const sum1 = xf["xl/worksheets/sheet1.xml"], sumRows = rowsOf(sum1);
  const pvHead = sumRows.find((r) => r.xml.includes("Of which climate change, to 2050 (value)"));
  ok(pvHead && cells(pvHead) === 10 && sumRows.filter((r) => r.n > pvHead.n && r.n <= pvHead.n + 6).every((r) => cells(r) === 10),
    "Excel Summary: the present value table has ten columns, in the header and the six scenario rows");
  ok(sum1.includes("discounted at the HM Treasury Green Book declining rate") && sum1.includes("Largest 1-in-100 event damage today: ") && sum1.includes("Event damages are not added across assets."),
    "Excel Summary: the Green Book rate in the title and a line for the largest 1-in-100 event damage today");
  const impRows = rowsOf(xf["xl/worksheets/sheet3.xml"]);
  const dmgCol = impRows[0].xml.match(/<c r="([A-Z]+)1"[^>]*t="inlineStr"><is><t[^>]*>Damage % in a 1-in-100 event after flood protection<\/t>/)?.[1];
  const p03 = impRows.find((r) => r.xml.includes(`>${escXml(A.P03.name)}</t>`) && r.xml.includes(`>${HORIZONS[0].label}</t>`) && r.xml.includes(">Tropical cyclones</t>"));
  const p03Cell = dmgCol && p03 && p03.xml.match(new RegExp(`<c r="${dmgCol}${p03.n}"[^>]*><v>([^<]+)</v></c>`));
  ok(p03Cell && Number(p03Cell[1]) > 0, `Excel Impacts: Miami, today, tropical cyclones has a number in "Damage % in a 1-in-100 event after flood protection" (column ${dmgCol}: ${p03Cell && p03Cell[1]})`);
  const nScen = Object.values(res.full.scenarios).reduce((t, s) => t + Object.keys(s).length, 0);
  eq([nScen, cells(rowsOf(xf["xl/worksheets/sheet4.xml"])[0])], [6, 9 + 7 * 6 + 1], "Excel Value at risk: the header has 9 + 7 columns for each of the 6 scenarios, and the 1-in-200 column");
  // a 0 in a 1-in-100 column must not read as "no flood risk": every such header says the damage is after flood protection (code-r0 MINOR)
  const varHeads = [...rowsOf(xf["xl/worksheets/sheet4.xml"])[0].xml.matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((m) => m[1]).filter((t) => t.includes("1-in-100"));
  eq([varHeads.length, varHeads.every((t) => t.includes("after flood protection"))], [2 + 6, true], "Excel Value at risk: the two 1-in-100 columns today and the one for each of the 6 scenarios say after flood protection");
  const sampleMd = reportText(res.full);
  const tlName = res.full.summary.by_horizon.today.tail_largest.name;
  const flat35 = /3\.5% (a year|discount)/;   // the removed flat rate, as the old texts wrote it
  ok(res.text.includes("climate change") && res.text.includes("Green Book") && !res.text.includes("3.5%") && !flat35.test(res.text), "model text: Green Book discount and the climate change part, no flat 3.5%");
  ok(sampleMd.includes("of which climate change") && sampleMd.includes("Green Book") && !flat35.test(sampleMd), "text client report: Green Book discount and the climate change part, no flat 3.5%");
  ok(sampleMd.includes(`Largest 1-in-100 event damage today: ${tlName}, `) && sampleMd.includes("1-in-100 event damage today (after flood protection) |") && sampleMd.includes("Event damages are not added across assets."),
    "text client report: names the largest 1-in-100 event damage today and has the asset table column");
  ok(METHOD.var.includes("Green Book") && !METHOD.var.includes("3.5%") && METHOD.var.includes("The climate change part is the total minus") && METHOD.var.includes("1980 for the flood maps") && METHOD.var.includes("subsidence")
    && METHOD.var.includes("1-in-100 event damage") && !METHOD.var.includes(String.fromCharCode(0x2014)), "METHOD.var: Green Book rate, climate change part measured from each dataset's baseline, event damage, no flat 3.5%, no em dash");
  // no valued asset with an event damage: null, and neither the Excel Summary nor the text report has the line
  const nv = buildResult(await screenPortfolio([{ name: "Phoenix", latitude: 33.4373, longitude: -112.0078 }], env, {}), "2026-12-03").full;
  const nvXlsx = unz(await toXlsx(nv, "https://example"));
  ok(nv.summary.by_horizon.today.tail_largest === null && !nvXlsx["xl/worksheets/sheet1.xml"].includes("Largest 1-in-100 event") && !reportText(nv).includes("Largest 1-in-100 event"),
    "one asset with no value: tail_largest is null, and the Excel Summary and text report have no Largest 1-in-100 event line");
  const zeroed = run.assets.map((a) => (a.risk ? { ...a, risk: { ...a.risk, per: Object.fromEntries(Object.entries(a.risk.per).map(([h, k]) => [h, { ...k, tail_100_pct: 0, tail_100_hazard: null, tail_100_loss: 0 }])) } } : a));
  ok(summarise(zeroed).by_horizon.today.tail_largest === null, "tail_largest is null when every valued asset's 1-in-100 event damage is 0");
}
console.log(`ok   exports: CSV ${csv.length} chars, xlsx ${xlsx.length} bytes, PDF ${pdf.length} bytes`);

// ---------------------------------------------------------------- HTTP API (screen, export, download)
const post = (path, body) => handleApi(path, new Request("https://x" + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), env, "https://x");
const s1 = await (await post("/api/screen", { assets: rows.slice(0, 3) })).json();
eq(s1.structured?.assets?.length, 3, "/api/screen returns the full result");
for (const fmt of ["csv", "xlsx", "pdf"]) {
  const e = await (await post("/api/export", { format: fmt, assets: s1.structured.assets })).json();
  const id = e.url?.match(/\/export\/([^.]+)\./)?.[1];
  const dl = id ? await serveExport(id, fmt, env) : null;
  ok(dl && dl.status === 200 && (await dl.arrayBuffer()).byteLength > 300, `/api/export ${fmt} -> stored and served (${e.filename})`);
}
const tampered = await (await post("/api/export", { format: "csv", assets: [{ ...s1.structured.assets[0], overall: { today: { score: 1 } } }] })).json();
ok(tampered.url, "export ignores scores sent by the browser and re-scores");
eq((await serveExport("AAAAAAAAAAAAAAAAAAAAAA", "csv", env)).status, 404, "unknown export id -> 404 page");
eq((await post("/api/export", { format: "exe", assets: [] })).status, 400, "unknown format refused");
console.log("ok   HTTP API: screen, export csv/xlsx/pdf, download, refusals");

// ---------------------------------------------------------------- c004: one PDF per hazard and asset
{
  const { PDFDocument, PDFArray, PDFPage, decodePDFRawStream } = await import("pdf-lib");
  const R = await import("../src/report.js");
  const { LIMIT_HAZARDS } = await import("../src/screen.js");
  const { HAZARD_PDF_PAGES, PORTFOLIO_PAGES } = await import("./unit/check.mjs");
  const Hz = await import("../src/hazards.js");
  const Cf = await import("../src/config.js");
  const IDS = Hz.HAZARD_IDS, HORIZON = Cf.HORIZON, full = res.full, assets = full.assets.filter((a) => a.overall);
  const lines4 = [];
  // The strings a PDF draws on each page, in drawing order (pdf-lib writes standard-font text as hex strings).
  const stringsOf = async (bytes) => {
    const doc = await PDFDocument.load(bytes);
    return doc.getPages().map((p) => {
      const c = p.node.Contents();
      const streams = c instanceof PDFArray ? c.asArray().map((r) => doc.context.lookup(r)) : [c];
      const body = streams.map((s) => Buffer.from(decodePDFRawStream(s).decode()).toString("latin1")).join("\n");
      return [...body.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)].map((m) => Buffer.from(m[1], "hex").toString("latin1"));
    });
  };

  // 1. The v2 PDF is the same document built by shared helpers: its page count and page titles (the title is the second string of a page).
  {
    const titles = (await stringsOf(pdf)).map((s) => s[1]);
    ok(PORTFOLIO_PAGES.includes(titles.length), `v2 PDF of the 12 sample assets: ${PORTFOLIO_PAGES.join(" or ")} pages (${titles.length})`);
    eq(titles.slice(0, 5), [REPORT.title, "Charts: scenarios, losses and change", "Charts: hazards and RCP scenarios", "Assets and scores", "Method, sources and limits"], "v2 PDF: the titles of pages 1 to 5");
    const methodCont = "Method, sources and limits (continued)";
    ok(titles.slice(5).every((t) => t === methodCont), `v2 PDF: every page from 6 on is headed "${methodCont}" (${JSON.stringify(titles.slice(5))})`);
    const longer = { ...full, method: { ...full.method, scale: "word ".repeat(3000) } };
    const cont = (await stringsOf(await buildPdf({ result: longer, image: null, reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: "https://example" }))).map((s) => s[1]);
    ok(cont.length > 5 && cont.slice(5).every((t) => t === methodCont) && !cont.includes(`${REPORT.title} (continued)`), `v2 PDF: a method paragraph that runs on continues under "${methodCont}", not under the document's title (${JSON.stringify(cont.slice(4, 7))})`);
  }

  // 2. Views and limits
  {
    const views = Object.fromEntries(IDS.map((h) => [h, R.hazardPdfViews(h)]));
    eq(IDS.filter((h) => HAZARDS.find((z) => z.id === h).type === "acute").map((h) => views[h]), Array(5).fill(["today", "ssp585_2050"]), "hazardPdfViews: the five acute hazards show today and 2050 SSP5-8.5");
    eq(IDS.filter((h) => HAZARDS.find((z) => z.id === h).type === "chronic").map((h) => views[h]), Array(4).fill(["ssp585_2050", "ssp585_2100"]), "hazardPdfViews: the four chronic hazards (sea level included) show 2050 and 2100 SSP5-8.5");
    eq(LIMIT_HAZARDS.length, METHOD.limits.length, "LIMIT_HAZARDS has one entry for each of METHOD.limits");
    ok(LIMIT_HAZARDS.every((x) => x === "all" || x === "portfolio" || (Array.isArray(x) && x.length > 0 && x.every((h) => IDS.includes(h)))), "LIMIT_HAZARDS: each entry is \"all\", \"portfolio\" (no hazard PDF, c106) or a list of hazard ids");
    const limitRows = (h) => METHOD.limits.map((t, i) => (LIMIT_HAZARDS[i] === "all" || LIMIT_HAZARDS[i].includes(h) ? i : -1)).filter((i) => i >= 0);
    eq([limitRows("coastal_flood"), limitRows("sea_level_rise"), limitRows("temperature_rise")], [[0, 1, 2, 4, 7, 8, 12], [0, 1, 2, 4, 5, 7, 9], [0, 1, 7, 9]], "limits that apply: coastal flood, sea level rise and temperature rise");
    eq(IDS.map((h) => R.hazardPdfModel(full, assets[0], h).limits), IDS.map((h) => limitRows(h).map((i) => METHOD.limits[i])), "the model's limits are the tagged rows of METHOD.limits");
    eq(METHOD.limits.length, 15, "METHOD.limits has 15 limits (c064, c033, c209, c106, c199, c253)");
  }

  // 3. The model equals the table
  {
    const before = JSON.stringify(full.assets);
    const views19 = new Set();
    let cells = 0, wrongScore = 0, wrongStar = 0, wrongToday = 0, badJoin = 0;
    const models = {};
    for (const a of assets) for (const h of IDS) {
      const m = R.hazardPdfModel(full, a, h);
      models[`${a.ref}/${h}`] = m;
      const chronic = HAZARDS.find((z) => z.id === h).type === "chronic";
      for (const row of m.grid) for (const c of row.cells) {
        const s = a.scores[h][c.view];
        const noToday = h === "sea_level_rise" ? "No Today score: read from the future coastal flood maps; for today see coastal flooding" : "No Today score: changes are measured from 1995-2014";   // c243
        if (c.view === "today" && chronic) { if (c.score !== null || c.why !== noToday) wrongToday++; continue; }
        views19.add(c.view); cells++;
        if (c.score !== (s?.score ?? null)) wrongScore++;
        const want = (s?.notes?.length ?? 0) > 0;
        if (c.star !== want) wrongStar++;
      }
      for (const line of m.flags) if (line.startsWith("*") && /, /.test(line.slice(line.lastIndexOf(": ") + 2))) badJoin++;
    }
    eq([views19.size, wrongScore, wrongStar, wrongToday, badJoin], [19, 0, 0, 0, 0], "model: every grid cell has its score and its star by the rule, the chronic Today cells say why, flag labels are joined with semicolons");
    lines4.push(`model: ${Object.keys(models).length} models, ${cells} cells checked`);
    const coast = models["P02/coastal_flood"], sea = models["P02/sea_level_rise"];
    const starred = (m) => m.grid.flatMap((r) => r.cells).filter((c) => c.star);
    eq([starred(coast).length, coast.flags.length], [14, 3], "P02 coastal flood: 14 starred cells and three flag lines");   // c018: the SSP2-4.5 and SSP5-8.5 views are flagged too
    eq(coast.flags[1], "* Flood maps: 2080 shown for 2100: 2100 SSP1-2.6; 2100 SSP2-4.5; 2100 SSP5-8.5; 2100 RCP2.6; 2100 RCP4.5; 2100 RCP8.5", "P02 coastal flood: the second flag line");
    eq([starred(sea).length, sea.flags.length], [18, 4], "P02 sea level rise: 18 starred cells and four flag lines");   // c018
    ok(HORIZONS.filter((h) => h.year === "2100" || h.scenario === "126" || h.scenario === "26").filter((h) => h.family).every((h) => sea.grid.flatMap((r) => r.cells).find((c) => c.view === h.id).star), "P02 sea level rise: every 2100 cell and every SSP1-2.6 and RCP2.6 cell is starred");
    eq(sea.flags.map((l) => l.split(": ")[0] + ": " + l.split(": ")[1]), ["* Flood maps: no low-emissions run, RCP4.5 shown", "* Flood maps: 2080 shown for 2100", "* SSP: flood maps from the matching RCP", "* RCP: local sea level from the matching SSP"], "P02 sea level rise: the four flag lines in the order of first sight");
    const cyc = models["P03/tropical_cyclone"];
    eq([starred(cyc).length, cyc.flags.map((l) => l.split(": ")[0] + ": " + l.split(": ")[1])], [18, ["* SSP: cyclone damage scales STORM's one future run (SSP5-8.5, 2015-2050) by warming, up to that run's own change", "* RCP: cyclone damage scales STORM's one future run (SSP5-8.5, 2015-2050) by the matching SSP's warming, up to that run's own change"]], "P03 cyclones: 18 starred cells and two flag lines, SSP then RCP (c018)");
    eq(models["P05/temperature_rise"].flags, ["No view of this hazard uses data borrowed from another scenario or year."], "P05 temperature rise: no flags");
    // the figures, recomputed from the scores
    const fig = (m, v) => m.figures.rows.find((r) => r.view === v).cells;
    const imp = (a, h, v) => a.scores[h][v].impact;
    const V = ["today", "ssp126_2050", "ssp245_2050", "ssp585_2050", "ssp585_2100", "rcp45_2050", "rcp85_2050"];
    let figOk = 0, figBad = [];
    const same = (got, want, what) => { if (JSON.stringify(got) === JSON.stringify(want)) figOk++; else figBad.push(`${what}: ${JSON.stringify(got)} vs ${JSON.stringify(want)}`); };
    for (const v of V) {
      let x = imp(A.P02, "coastal_flood", v), s = A.P02.scores.coastal_flood[v];
      same(fig(models["P02/coastal_flood"], v), [(x.d100 ?? 0).toFixed(1), (x.ead * 100).toFixed(3), ((x.ead_unprotected ?? x.ead) * 100).toFixed(3), Math.round(x.ead * A.P02.value).toLocaleString("en-GB"), (x.downtime_days ?? 0).toFixed(1), (x.days_affected ?? 0).toFixed(1)], `P02 coastal flood ${v}`);
      s = A.P03.scores.tropical_cyclone[v]; x = s.impact;
      same(fig(models["P03/tropical_cyclone"], v), [s.value.toFixed(2), x.w100 != null ? String(Math.round(x.w100 / 0.88)) : "-", (x.ead * 100).toFixed(3), Math.round(x.ead * A.P03.value).toLocaleString("en-GB"), (x.downtime_days ?? 0).toFixed(1)], `P03 cyclone ${v}`);
      s = A.P05.scores.extreme_heat[v]; x = s.impact;
      same(fig(models["P05/extreme_heat"], v), [String(heatDays(x.hd35 ?? 0)), String(heatDays(x.hi39 ?? 0)), `${toward0(x.hd30 ?? 0, 0)} / ${toward0(x.hd40 ?? 0, 0)}`, String(toward0(x.tr ?? 0, 0)), (x.lost_days ?? 0).toFixed(1), (x.hours_lost_pct ?? 0).toFixed(1)], `P05 heat ${v}`);
      s = A.P11.scores.wildfire[v]; x = s.impact;
      same(fig(models["P11/wildfire"], v), [s.value.toFixed(2), x.fwi_ratio != null ? x.fwi_ratio.toFixed(2) : "-", x.urban_factor != null ? x.urban_factor.toFixed(2) : "-", (x.ead * 100).toFixed(3), Math.round(x.ead * A.P11.value).toLocaleString("en-GB"), (x.downtime_days ?? 0).toFixed(1)], `P11 wildfire ${v}`);
      s = A.P06.scores.drought[v];
      same(fig(models["P06/drought"], v), s ? [`${s.value >= 0 ? "+" : ""}${s.value.toFixed(2)}`, s.impact.days_affected != null ? String(Math.round(s.impact.days_affected)) : "-"] : ["-", "-"], `P06 drought ${v}`);
    }
    eq(figBad, [], "figures: every cell is the field and format of FIGURES (P02 coastal flood, P03 cyclone, P05 heat, P11 wildfire, P06 drought; 7 views each)");
    ok(figOk === 35, `figures: ${figOk} rows recomputed`);
    const gridStar = (m, v) => m.grid.flatMap((r) => r.cells).find((c) => c.view === v).star;
    ok(V.every((v) => models["P02/coastal_flood"].figures.rows.find((r) => r.label.startsWith(HORIZON[v].short)).label.endsWith(" *") === gridStar(models["P02/coastal_flood"], v)), "figures: the View cell is starred as the grid's cell is");
    const synth = JSON.parse(JSON.stringify(A.P06)); synth.scores.drought.ssp585_2050.impact = { days_affected: null };
    eq(R.hazardPdfModel(full, synth, "drought").figures.rows.find((r) => r.view === "ssp585_2050").cells[1], "-", "figures: a drought view with no dry spell data prints a dash");
    // the model of a one-asset screening (what the route does) equals the model of the 12-asset result
    const one = buildResult(await screenPortfolio([rows[1]], env, {}), "2026-12-03").full;
    eq(R.hazardPdfModel(one, one.assets[0], "coastal_flood"), models["P02/coastal_flood"], "model: a one-asset screening of P02 gives the same model as the 12-asset result");
    eq(JSON.stringify(full.assets) === before, true, "model: the score objects are unchanged after 108 models");
    const mm = models["P02/coastal_flood"].method;
    ok(mm.scenarios.includes("this PDF stars them; see Flags") && !mm.scenarios.includes("the card flags these") && METHOD.scenarios.includes("the card flags these"), "model: the scenarios paragraph says the PDF stars borrowed data; METHOD is unchanged");
    ok(models["P02/coastal_flood"].protection.startsWith("Damage is after the local flood protection standard") || models["P02/coastal_flood"].protection.startsWith("No defences recorded"), "model: flood hazards say what protection the damage is after");
    eq(models["P05/extreme_heat"].protection, null, "model: only flood hazards have a protection line");
    eq(models["P02/coastal_flood"].why.map((w) => w.label), ["Today", "2050 SSP2-4.5", "2050 SSP5-8.5", "2100 SSP5-8.5"], "model: each Why line names its view");
    eq(models["P05/temperature_rise"].why.map((w) => w.label), ["2050 SSP2-4.5", "2050 SSP5-8.5", "2100 SSP5-8.5"], "model: a chronic hazard has no Today reason");
  }

  // The card: the "PDF" link of each hazard row, its state and status line. The card's own functions run against stand-ins.
  {
    const src = readFileSync(new URL("../src/app.html", import.meta.url), "utf8");
    const fnSrc = (name) => (src.match(new RegExp(`^  function ${name}\\([^]*?^  \\}$`, "m")) || [""])[0];
    const detail = fnSrc("detailHtml"), setRes = fnSrc("setResult");
    ok(detail.includes(`<button class="link hpdf" data-action="hazard-pdf" data-hazard="' + z.id + '"`) && detail.includes(`aria-label="Download the ' + esc(z.label) + ' PDF for ' + esc(a.name) + '">`) && detail.includes('"Making..." : "PDF"'),
      "card: each hazard row of the detail has a PDF link, named for the hazard and the asset through esc()");
    ok(src.includes(".hpdf { margin-left: 6px; padding: 6px 4px; }") && /act === "hazard-pdf"/.test(src) && /act === "hp-reopen"/.test(src) && /S\.hp = \{ busy: null, status: "", error: false, url: \{\}/.test(setRes), "card: the style, both click actions, and a new screening clears the hazard PDF state");
    const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const S = { sel: 2, hp: { busy: null, status: "", error: false, url: {}, last: null, key: null }, result: { assets: [{ i: 2, ref: "P02", name: "Rotterdam", address: "x", city: "R", country: "NL", type: "Warehouse", value: 22e6, revenue: null, location: { latitude: 51.952, longitude: 4.045, precision: "coordinates" }, problem: null }] } };
    const HZ = [{ id: "coastal_flood", label: "Coastal flooding" }, { id: "temperature_rise", label: "Temperature rise" }];
    const calls = [], renders = [], downloads = [];
    let reply = { url: "https://x/export/abc.pdf", filename: "f.pdf" };
    const api = (path, body) => { calls.push([path, body]); return Promise.resolve(reply); };
    const host = { download: (...a) => downloads.push(a) };
    const make = new Function("S", "HZ", "renderResult", "api", "host", "MIME", "esc", `${fnSrc("hazardPdf")}\n${fnSrc("hazardPdfLine")}\nreturn { hazardPdf: hazardPdf, hazardPdfLine: hazardPdfLine };`);
    const card = make(S, HZ, () => renders.push(JSON.stringify({ busy: S.hp.busy, status: S.hp.status, error: S.hp.error })), api, host, { pdf: "application/pdf" }, esc);
    const flush = () => new Promise((r) => setTimeout(r, 5));
    card.hazardPdf("coastal_flood"); card.hazardPdf("temperature_rise");               // the second click is ignored while the first is being made
    eq(renders, [JSON.stringify({ busy: "2-coastal_flood", status: "Making the Coastal flooding PDF...", error: false })], "card: a click marks that link busy and says what is being made");
    await flush();
    eq(calls.length, 1, "card: one request while one PDF is being made");
    eq(calls[0], ["/api/export", { format: "hazard-pdf", hazard: "coastal_flood", assets: [{ ref: "P02", name: "Rotterdam", address: "x", city: "R", country: "NL", type: "Warehouse", value: 22e6, revenue: null, location: S.result.assets[0].location, problem: null }] }], "card: the request is the one asset as the exports send it, with the hazard id");
    eq([S.hp.busy, S.hp.status, S.hp.last, Object.keys(S.hp.url), downloads], [null, "", "2-coastal_flood", ["2-coastal_flood"], [["https://x/export/abc.pdf", "f.pdf", "application/pdf"]]], "card: the file is offered for download and kept for reopening");
    eq(card.hazardPdfLine(S.result.assets[0]), '<p class="status">Ready: <button class="link" data-action="hp-reopen" data-key="2-coastal_flood">Coastal flooding</button> PDF (the link works for 24 hours).</p>', "card: the status line links the file again");
    eq(card.hazardPdfLine({ i: 12 }), "", "card: the ready line is not shown on another asset");
    reply = { error: { message: "No <b>map</b> today" } };
    card.hazardPdf("temperature_rise"); await flush();
    eq([S.hp.busy, S.hp.error, card.hazardPdfLine(S.result.assets[0])], [null, true, '<p class="status error">No &lt;b&gt;map&lt;/b&gt; today</p>'], "card: an error message is shown, through esc()");
    eq([card.hazardPdfLine({ i: 12 }), card.hazardPdfLine({ i: 20 })], ["", ""], "card: an error (or the Making line) is shown only under the asset it was for, not under another asset (12 and 20 do not match 2)");
  }

  // 6. File name (before the PDFs, which use it)
  eq([R.assetSlug("Rotterdam port warehouse"), R.assetSlug("Café Zürich / HQ"), R.assetSlug("???"), R.assetSlug("x".repeat(39) + "-" + "y".repeat(20)), R.assetSlug("a".repeat(60)).length],
    ["rotterdam-port-warehouse", "cafe-zurich-hq", "asset", "x".repeat(39), 40], "file name: the slug");
  eq(R.hazardPdfName({ checked_on: "2026-12-14" }, { name: "Rotterdam port warehouse" }, "coastal_flood"), "AFC-climate-risk-screening-2026-12-14-rotterdam-port-warehouse-coastal_flood.pdf", "file name: the worked example");

  // 4 and 5. The PDFs
  {
    const reader = new Reader(env), stats0 = [];
    const ms = [], bytesAll = [], mapRects = [];
    const tally = { four: 0, five: 0, moved: 0, mapsNull: 0, dropped: 0, bad: [] };
    const low = [Infinity, Infinity, Infinity];
    const keep = new Map();
    const NICK = new Set(["P02/coastal_flood", "P03/tropical_cyclone", "P05/extreme_heat", "P05/temperature_rise", "P06/precipitation_change", "P07/river_flood", "P11/wildfire", "P02/sea_level_rise"]);
    for (const a of assets) for (const h of IDS) {
      const t0 = performance.now();
      const maps = await R.hazardPdfMaps(reader, a, h);
      const t1 = performance.now(), stats = {};
      const bytes = await R.buildHazardPdf({ result: full, asset: a, hazard: h, maps, reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: "https://example", stats });
      ms.push([performance.now() - t0, t1 - t0, a.ref + "/" + h]); bytesAll.push(bytes.length);
      const key = `${a.ref}/${h}`, doc = await PDFDocument.load(bytes), m = R.hazardPdfModel(full, a, h);
      if (NICK.has(key)) keep.set(key, bytes);
      for (const mp of maps) { if (!mp) tally.mapsNull++; else mapRects.push(mp.items.filter((i) => i.t === "rect").length); }
      if (Buffer.from(bytes.slice(0, 5)).toString() !== "%PDF-") tally.bad.push(`${key}: not a PDF`);
      if (!HAZARD_PDF_PAGES.includes(stats.pages) || stats.pages !== doc.getPageCount()) tally.bad.push(`${key}: pages ${stats.pages} (loaded ${doc.getPageCount()})`);
      if (!stats.titles[1].startsWith("Map: ") || !stats.titles[2].startsWith("Map: ") || stats.titles[3] !== `Method, sources and limits: ${HAZARDS.find((z) => z.id === h).label}` || (stats.titles[4] && stats.titles[4] !== `${stats.titles[3]} (continued)`)) tally.bad.push(`${key}: titles ${JSON.stringify(stats.titles)}`);
      if (stats.lowest[0] < 66 || stats.lowest[1] < 42 || stats.lowest[2] < 42) tally.bad.push(`${key}: lowest ${JSON.stringify(stats.lowest)}`);
      if (doc.getTitle() !== m.title || doc.getSubject() !== R.HAZARD_PDF_SUBJECT || doc.getCreator() !== REPORT.creator) tally.bad.push(`${key}: metadata ${doc.getTitle()} | ${doc.getSubject()} | ${doc.getCreator()}`);
      tally[stats.pages === 5 ? "five" : "four"]++; if (stats.flagsMoved) tally.moved++;
      tally.dropped += stats.dropped[0] + stats.dropped[1];
      stats.lowest.forEach((v, i) => { low[i] = Math.min(low[i], v); });
      stats0.push(stats);
    }
    eq(tally.bad, [], "hazard PDFs: all 108 start %PDF-, load, have 4 or 5 pages with the right titles, keep inside the page, and carry the title, subject and creator");
    eq([stats0.length, tally.mapsNull, tally.dropped], [108, 0, 0], "hazard PDFs: 108 made, no map missing, no line dropped on a map page");
    const sorted = (v) => [...v].sort((p, q) => p - q), med = (v) => sorted(v)[Math.floor(v.length / 2)];
    const slow = [...ms].sort((p, q) => q[0] - p[0])[0], big = Math.max(...bytesAll);
    lines4.push(`108 hazard PDFs: ${tally.four} of 4 pages, ${tally.five} of 5; Flags moved to page 4 in ${tally.moved}; lowest line on pages 1 to 3: ${low.map((v) => v.toFixed(1)).join(", ")}; dropped lines ${tally.dropped}; maps missing ${tally.mapsNull}`);
    lines4.push(`bytes: median ${med(bytesAll)}, largest ${big}, smallest ${Math.min(...bytesAll)}; time in Node (maps + PDF): median ${med(ms.map((x) => x[0])).toFixed(1)} ms, slowest ${slow[0].toFixed(1)} ms (${slow[2]}; maps ${slow[1].toFixed(1)} ms); over 1 MB: ${bytesAll.filter((n) => n > 1e6).length}; over 1 second: ${ms.filter((x) => x[0] > 1000).length}; largest map ${Math.max(...mapRects)} rects`);

    // The time of each stage of one PDF in Node (the Worker's plan is not known, c111): screening the one asset, the window, the basemap, the two maps, the PDF
    for (const [ref, hz] of [["P02", "coastal_flood"], ["P03", "tropical_cyclone"], ["P05", "extreme_heat"]]) {
      const a = assets.find((x) => x.ref === ref), vs = R.hazardPdfViews(hz), { latitude: lat, longitude: lon } = a.location, lap = [performance.now()];
      await screenPortfolio([rows[Number(ref.slice(1)) - 1]], env, {}); lap.push(performance.now());
      const win = await mapWindow(reader, { lat, lon, hazard: hz, views: vs }); lap.push(performance.now());
      const ln = await basemapFor(reader, mapFrame(win)); lap.push(performance.now());
      const two = vs.map((view) => hazardMapDraw(win, ln, { lat, lon, hazard: hz, view, name: a.name, riverMap: a.region?.river_map })); lap.push(performance.now());
      await R.buildHazardPdf({ result: full, asset: a, hazard: hz, maps: two, reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: "https://example" }); lap.push(performance.now());
      const ms1 = lap.slice(1).map((t, i) => (t - lap[i]).toFixed(1));
      lines4.push(`stages of ${ref} ${hz} in Node: screening the asset ${ms1[0]} ms, window ${ms1[1]}, basemap ${ms1[2]}, two maps ${ms1[3]}, PDF ${ms1[4]}`);
    }

    // drawItems: P02's coastal flood map puts the asset circle where worked example 1 says
    const map = (await R.hazardPdfMaps(reader, A.P02, "coastal_flood"))[1], circles = [], rects = [], dashes = [];
    const fakePage = { drawCircle: (o) => circles.push(o), drawRectangle: (o) => rects.push(o), drawSvgPath: (p, o) => dashes.push(o), drawLine() {}, drawText() {} };
    R.drawItems({ page: fakePage, font: { widthOfTextAtSize: () => 0 }, bold: { widthOfTextAtSize: () => 0 }, clean: (t) => t }, map.items, 36, 511.28, 0.977667);
    const asset = circles[0];
    ok(circles.length === 1 && Math.abs(asset.x - 269.94) < 0.01 && Math.abs(asset.y - 273.67) < 0.01, `drawItems: the asset circle is at (${asset?.x.toFixed(2)}, ${asset?.y.toFixed(2)}), want (269.94, 273.67)`);
    ok(rects.some((o) => o.borderDashArray && Math.abs(o.borderDashArray[0] - 3 * 0.977667) < 1e-9) && rects.every((o) => o.color || o.borderColor), "drawItems: a dashed ring (rect with dash) is dashed by dash x scale");
    const polyDash = [];
    R.drawItems({ page: { ...fakePage, drawSvgPath: (p, o) => polyDash.push(o) }, font: null, bold: null, clean: (t) => t }, [{ t: "poly", pts: [[0, 0], [10, 10]], stroke: "#000000", sw: 1, dash: [3, 2] }], 0, 0, 2);
    eq(polyDash[0].borderDashArray, [3, 2], "drawItems: a poly with dash passes the dash as it is (pdf-lib sets it after the path's own scale)");

    // a legend entry with shape "outline" is an unfilled stroked square with its dash
    const seen = [], orig = PDFPage.prototype.drawRectangle;
    PDFPage.prototype.drawRectangle = function (o) { seen.push(o); return orig.call(this, o); };
    try {
      const stub = { w: 480, h: 480, title: "Stub", subtitle: "stub", legend: [{ label: "Dashed", colour: "#111111", shape: "outline", dash: [3, 2] }, { label: "Solid", colour: "#111111", shape: "outline" }], items: [], note: ["note"] };
      await R.buildHazardPdf({ result: full, asset: A.P02, hazard: "coastal_flood", maps: [stub, null], reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: "https://example" });
    } finally { PDFPage.prototype.drawRectangle = orig; }
    const outline = seen.filter((o) => o.width === 7 && o.height === 7 && o.borderColor && !o.color);
    ok(outline.length === 2 && JSON.stringify(outline[0].borderDashArray) === "[3,2]" && outline[1].borderDashArray === undefined, `legend: an outline entry is an unfilled 7 x 7 square with its dash (${outline.length} found)`);

    // 5. No map
    const down = new Reader({ ASSETS: { fetch: async () => { throw new Error("tiles down"); } } }, "https://x");
    const none = await R.hazardPdfMaps(down, A.P02, "coastal_flood");
    eq(none, [null, null], "no map: a Reader whose fetch fails gives two nulls, without throwing");
    const st5 = {}, bytes5 = await R.buildHazardPdf({ result: full, asset: A.P02, hazard: "coastal_flood", maps: none, reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: "https://example", stats: st5 });
    const pages5 = await stringsOf(bytes5);
    ok(HAZARD_PDF_PAGES.includes(st5.pages) && st5.titles[1].startsWith("Map: ") && st5.titles[2].startsWith("Map: "), "no map: the PDF still has 4 or 5 pages, pages 2 and 3 titled \"Map: ...\"");
    ok(pages5[1].some((t) => t.includes("The map could not be drawn this time")) && pages5[2].some((t) => t.includes("The map could not be drawn this time")), "no map: pages 2 and 3 say the map could not be drawn");
    const noBase = fakeEnv(); const f0 = noBase.ASSETS.fetch; noBase.ASSETS.fetch = (req) => (new URL(req.url).pathname.includes("basemap") ? Promise.reject(new Error("basemap down")) : f0(req));
    const part = await R.hazardPdfMaps(new Reader(noBase), A.P02, "coastal_flood");
    ok(part.every((x) => x && x.meta.basemap === null), "no map: a failed basemap read still draws both maps, without coast and borders");

    // the PDFs for Nick
    let out = new URL("./out/pdf/", import.meta.url), where = "test/out/pdf", temp = null;
    try { mkdirSync(out, { recursive: true }); writeFileSync(new URL(".probe", out), ""); rmSync(new URL(".probe", out), { force: true }); } catch { temp = mkdtempSync(join(tmpdir(), "afc-pdf-")); out = pathToFileURL(temp + "/"); where = "a temporary folder (test/out is not writable here)"; }
    const written = [];
    for (const [key, bytes] of keep) { const a = key.split("/"), name = R.hazardPdfName(full, assets.find((x) => x.ref === a[0]), a[1]); writeFileSync(new URL(name, out), bytes); written.push(`${name} ${bytes.length}`); }
    if (temp) rmSync(temp, { recursive: true, force: true });
    ok(written.length === 8, `the PDFs for Nick: ${written.length} written to ${where}`);
    lines4.push(`PDFs for Nick: ${written.length} written to ${where}: ${written.join(", ")}`);
  }

  // 7. Route
  {
    const asBody = (a) => ({ ref: a.ref, name: a.name, address: a.address, city: a.city, country: a.country, type: a.type, value: a.value, revenue: a.revenue, location: a.location, problem: a.problem });
    const msg = async (r) => (await r.json()).error?.message;
    const BAD = "Send one located asset and a hazard.";
    const p02 = asBody(A.P02);
    eq([await msg(await post("/api/export", { format: "hazard-pdf", assets: [p02] })), await msg(await post("/api/export", { format: "hazard-pdf", hazard: "flooding", assets: [p02] })),
      await msg(await post("/api/export", { format: "hazard-pdf", hazard: "coastal_flood", assets: [p02, asBody(A.P03)] })), await msg(await post("/api/export", { format: "hazard-pdf", hazard: "coastal_flood", assets: [{ name: "Nowhere" }] }))], [BAD, BAD, BAD, BAD],
      "route: no hazard, an unknown hazard, two assets and an asset with no coordinates answer \"Send one located asset and a hazard.\"");
    eq((await post("/api/export", { format: "hazard-pdf", hazard: "coastal_flood", assets: [] })).status, 400, "route: no asset answers 400");
    const sea = await post("/api/export", { format: "hazard-pdf", hazard: "coastal_flood", assets: [{ name: "Mid-Atlantic", latitude: 30, longitude: -40 }] });
    const seaProblem = (await screenPortfolio([{ name: "Mid-Atlantic", latitude: 30, longitude: -40 }], env, {})).assets[0].problem;
    eq([sea.status, await msg(sea)], [422, seaProblem], "route: an asset at sea answers 422 with the problem the screening gives it");
    const good = await post("/api/export", { format: "hazard-pdf", hazard: "coastal_flood", assets: [p02] }), g = await good.json();
    const day = new Date().toISOString().slice(0, 10);
    eq([good.status, g.filename, g.expires_in_hours, /\/export\/[A-Za-z0-9_-]+\.pdf$/.test(g.url || "")], [200, R.hazardPdfName({ checked_on: day }, A.P02, "coastal_flood"), 24, true], "route: P02 coastal flood answers a .pdf link, the file name of hazardPdfName, 24 hours");
    const id = g.url.match(/\/export\/([^.]+)\./)[1], kept = await env.EXPORTS.getWithMetadata(`x/${id}`);
    eq([kept.metadata, Buffer.from(kept.value.slice(0, 5)).toString()], [{ filename: g.filename, fmt: "pdf" }, "%PDF-"], "route: the stored bytes are a PDF, with fmt pdf and the file name");
    const served = await serveExport(id, "pdf", env);
    eq([served.status, served.headers.get("content-type"), /^inline;/.test(served.headers.get("content-disposition"))], [200, "application/pdf", true], "route: the link serves application/pdf inline");
    const doc = await PDFDocument.load(new Uint8Array(await served.arrayBuffer()));
    ok(doc.getTitle().startsWith("Coastal flooding: ") && HAZARD_PDF_PAGES.includes(doc.getPageCount()), `route: the served PDF is the coastal flood PDF (${doc.getTitle()}, ${doc.getPageCount()} pages)`);
    const noStore = { ...env, EXPORTS: undefined };
    eq((await handleApi("/api/export", new Request("https://x/api/export", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ format: "hazard-pdf", hazard: "coastal_flood", assets: [p02] }) }), noStore, "https://x")).status, 503, "route: no EXPORTS answers 503");
    // a failed store write answers a plain sentence, no stack
    const broken = fakeEnv(); broken.EXPORTS.put = async () => { throw new Error("KV put failed: daily limit"); };
    const call = (body) => handleApi("/api/export", new Request("https://x/api/export", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), broken, "https://x");
    const logged = console.error; console.error = () => {};            // the routes log the stack of a failure; the test does not need to see it
    let failed, failedText, csvFailed;
    try {
      failed = await call({ format: "hazard-pdf", hazard: "coastal_flood", assets: [p02] }); failedText = await failed.text();
      csvFailed = await call({ format: "csv", assets: [p02] });
    } finally { console.error = logged; }
    ok(failed.status === 503 && JSON.parse(failedText).error.message === "The PDF was made but couldn't be saved. Please try again in a moment." && !/KV put|daily limit|\.js:|\bat /.test(failedText), `route: a failed store write answers a plain sentence (${failed.status} ${failedText})`);
    lines4.push(`a failed EXPORTS write: hazard-pdf answers ${failed.status} ${JSON.parse(failedText).error.code}; the portfolio csv answers ${csvFailed.status} ${(await csvFailed.text()).slice(0, 90)}`);

    // a throw while the asset is screened (tiles unreadable) reaches the route's own catch: a plain JSON sentence with the CORS header, no stack
    const tilesDown = fakeEnv(); tilesDown.ASSETS.fetch = async () => { throw new Error("tiles down: hidden detail"); };
    const callDown = (body) => handleApi("/api/export", new Request("https://x/api/export", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), tilesDown, "https://x");
    console.error = () => {};
    let thrown = null, downRes = null, downText = "";
    try {
      try { downRes = await callDown({ format: "hazard-pdf", hazard: "coastal_flood", assets: [p02] }); downText = await downRes.text(); } catch (e) { thrown = e; }
    } finally { console.error = logged; }
    ok(thrown === null, `route: a throw while the asset is screened does not escape the route (${thrown?.message})`);
    ok(downRes && downRes.status === 500 && downRes.headers.get("access-control-allow-origin") === "*" && JSON.parse(downText).error.code === "FAILED" && JSON.parse(downText).error.message === "Something went wrong. Please try again." && !/tiles down|hidden detail|\.js:|\bat /.test(downText),
      `route: and answers a plain sentence with the CORS header and no stack (${downRes?.status} ${downText})`);
  }

  console.log(`ok   c004 hazard PDF: model, ${assets.length * IDS.length} PDFs, maps, file name, route`);
  for (const l of lines4) console.log("     " + l);
}

// ---------------------------------------------------------------- MCP
const mcp = async (method, params) => (await (await handleMcp(new Request("https://x/mcp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }), env)).json()).result;
const tools = (await mcp("tools/list")).tools;
eq(tools.map((t) => t.name), ["screen_climate_risk"], "one tool");
eq(tools[0]._meta["openai/outputTemplate"], CARD_URI, "tool points at the card");
ok(tools[0].annotations.readOnlyHint === true, "read-only tool");
const card = (await mcp("resources/read", { uri: CARD_URI })).contents[0];
ok(card.text.includes("maplibre") && !card.text.includes("__CONFIG__") && card.mimeType === "text/html;profile=mcp-app", "card HTML filled in");
eq(card._meta["openai/widgetCSP"].connect_domains, ["https://x", "https://tiles.openfreemap.org"], "card CSP: own origin and base map only");
const GPT = { "openai/locale": "en-GB", "openai/userAgent": "test" };   // ChatGPT sends openai/* keys with each call
const up = await mcp("tools/call", { name: "screen_climate_risk", arguments: {}, _meta: GPT });
eq(up.structuredContent.mode, "upload", "no assets -> upload card");
ok(/result card is open/.test(up.content[0].text), "ChatGPT: no assets -> told the card is open");
const full = await mcp("tools/call", { name: "screen_climate_risk", arguments: { assets: [{ name: "Phoenix", latitude: 33.4373, longitude: -112.0078 }] }, _meta: GPT });
ok(full._meta?.full?.assets?.[0]?.scores && !full.structuredContent.assets[0].scores, "full result in _meta, compact in structuredContent");
ok(/^Screened 1 asset /.test(full.content[0].text) && !full.content[0].text.includes("## "), "ChatGPT: short summary text, as reviewed");
const many = await mcp("tools/call", { name: "screen_climate_risk", arguments: { assets: Array.from({ length: 61 }, (_, i) => ({ name: `a${i}`, latitude: 10, longitude: 10 })) }, _meta: GPT });
ok(many.isError && /upload/.test(many.content[0].text), "over 60 in the chat -> points to the upload box");
console.log("ok   MCP: tools/list, card resource and CSP, upload mode, full result in _meta, limits");
{ // c004, test 8: the hazard PDF changes neither the tool nor the card's CSP lists
  const tl = (await mcp("tools/list")).tools;
  eq([tl.map((t) => t.name), JSON.stringify(tl).includes("hazard-pdf"), tl[0]._meta["openai/outputTemplate"]], [["screen_climate_risk"], false, CARD_URI], "c004: one tool, pointing at the card, and its definition does not mention the hazard PDF");
  eq([card._meta.ui.csp.connectDomains, card._meta.ui.csp.resourceDomains], [["https://x", "https://tiles.openfreemap.org"], ["https://x", "https://tiles.openfreemap.org"]], "c004: the card's CSP lists are the same");
}

// ---------------------------------------------------------------- MCP clients without the card (Claude Code, Codex, Cursor...)
const up2 = await mcp("tools/call", { name: "screen_climate_risk", arguments: {} });
ok(up2.structuredContent.mode === "upload" && /latitude/.test(up2.content[0].text) && !/is open/.test(up2.content[0].text), "text client: no assets -> told how to pass them");
const txt = await mcp("tools/call", { name: "screen_climate_risk", arguments: { assets: [
  { name: "Phoenix hub", latitude: 33.4373, longitude: -112.0078, type: "warehouse", value: 20e6, revenue: 5e6 },
  { name: "Manila office", latitude: 14.5547, longitude: 121.0244, type: "office", value: 8e6 },
  { name: "Mid-Atlantic", latitude: 30, longitude: -40 }] } });
const md = txt.content[0].text;
ok(/^Screened 3 assets/.test(md), "text client: starts with the summary line");
for (const h of ["## Portfolio by scenario and horizon", "## Assets: overall score and impacts", "## Hazard scores", "## Why the High and Very high scores", "## Not located", "## Files", "## Method and limits"]) ok(md.includes(h), `text client: report has "${h}"`);
ok(/\| 2100, RCP8\.5 \* \|/.test(md) && /\| Phoenix hub \| United States \|/.test(md), "text client: every view in the portfolio table, assets in rows");
ok(/Heat 5 Very high \(\d+ days a year above 35 C/.test(md), "text client: High scores explained with the measured value");
ok(/Present value of expected losses .*SSP5-8\.5: [\d,]+ to 2050/.test(md), "text client: present value of losses by scenario");
ok(/SSP5-8\.5: [\d,]+ to 2050 \(of which climate change -?[\d,]+\), [\d,]+ to 2100 \(of which climate change -?[\d,]+\)/.test(md) && md.includes("Green Book") && !/3\.5% (a year|discount)/.test(md),
  "text client: each scenario's present value is followed by its climate change part, discounted at the Green Book rate (no flat 3.5%)");
ok(/utm_campaign=climate-risk-mcp/.test(md) && !/utm_source=chatgpt/.test(md), "text client: links tagged for MCP, not ChatGPT");
const links = [...md.matchAll(/https:\/\/x\/export\/([A-Za-z0-9_-]+)\.(xlsx|pdf|csv)/g)];
eq(links.map((m) => m[2]), ["xlsx", "pdf", "csv"], "text client: Excel, PDF and CSV links");
for (const [, id, fmt] of links) {
  const d = await serveExport(id, fmt, env);
  ok(d.status === 200 && (await d.arrayBuffer()).byteLength > 300, `text client: ${fmt} link downloads`);
}
ok(md.length < 20000, `text client: report is compact (${md.length} chars for 3 assets)`);
const rep = md.match(/- Interactive report[^:]*: https:\/\/x\/export\/([A-Za-z0-9_-]+)\.html/);
ok(rep && md.indexOf("Interactive report") < md.indexOf("Excel workbook"), "text client: interactive report listed first");
if (rep) {
  const page = await serveExport(rep[1], "html", env);
  const html = await page.text();
  ok(page.status === 200 && /text\/html/.test(page.headers.get("content-type")) && /inline/.test(page.headers.get("content-disposition")), "interactive report served inline as HTML");
  ok(html.includes("toolResponseMetadata: { full: {") && html.includes('"name":"Phoenix hub"') && html.includes('content="noindex, nofollow"'), "report page carries the full result and is not indexed");
  ok(html.includes("utm_campaign=climate-risk-mcp") && !html.includes("utm_source=chatgpt"), "report page links tagged for MCP");
  ok(!/<\/script>[^]*__CONFIG__/.test(html) && !html.includes("/*__CHARTS__*/"), "report page has the card config and charts built in");
}
eq((await post("/api/export", { format: "html", assets: [] })).status, 400, "/api/export still refuses html");
const forced = await (await handleMcp(new Request("https://x/mcp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "screen_climate_risk", arguments: { assets: [{ name: "P", latitude: 33.4373, longitude: -112.0078 }] } } }) }), { ...env, TEXT_REPORT: "short" })).json();
ok(!forced.result.content[0].text.includes("## "), "TEXT_REPORT=short forces the short text");
const many2 = await mcp("tools/call", { name: "screen_climate_risk", arguments: { assets: Array.from({ length: 61 }, (_, i) => ({ name: `a${i}`, latitude: 10, longitude: 10 })) } });
ok(many2.isError && /batch/.test(many2.content[0].text), "text client: over 60 -> told to send batches");
const ts = await textServer.handleMessage({ jsonrpc: "2.0", id: 1, method: "tools/list" }, env, "https://x");
ok(!ts.result.tools[0]._meta && /Markdown report/.test(ts.result.tools[0].description) && !/card/.test(ts.result.tools[0].description), "stdio build: tool without the card");
eq((await textServer.handleMessage({ jsonrpc: "2.0", id: 2, method: "resources/list" }, env, "https://x")).result.resources, [], "stdio build: no resources");
console.log("ok   MCP text clients: full Markdown report, interactive report, files, MCP links, batches, stdio tool");

// ---------------------------------------------------------------- what the method and limits texts say (flood maps, protection, coast, wind)
const EM_DASH = String.fromCharCode(0x2014);
const [, , limFlood, limRiver, limCoast, , limWind] = METHOD.limits;
ok(METHOD.limits.length === 15, "method limits: fifteen items");
ok(METHOD.limits.every((l) => !l.includes("implicit in the global model")), "method limits: no claim that the coastal maps assume no defences");
ok(["the flood scores use those depths", "lower only the flood damage", "FLOPROS", "0.75 degree", "else none"].every((s) => limFlood.includes(s)),
  "method limits: item 3 says the scores use unprotected depths and what FLOPROS lowers, with the 0.75 degree spread");
ok(limCoast.includes("waves") && limCoast.includes("subsidence"), "method limits: item 5 says the coastal maps leave out waves and have no subsidence today");
ok(limWind.includes("tropical cyclones only") && limWind.includes("Extratropical windstorms"), "method limits: item 7 says wind is tropical cyclones only");
ok(METHOD.impacts.includes("loss given fire. Disruption:") && !METHOD.impacts.includes('" +'), "method impacts: no stray quote and plus sign between fire and disruption");
ok(METHOD.impacts.includes("x 40% (a typical labour share") && !METHOD.impacts.includes("${"), "method impacts: labour share still filled in from config");
ok(METHOD.impacts.includes("within 0.75 degree"), "method impacts: coastal standard can come from within 0.75 degree");
ok(METHOD.impacts.includes("full restoration times for floods") && METHOD.impacts.includes("recovery times for wind and fire") && !METHOD.impacts.includes("restoration and recovery times"),
  "method impacts: flood downtime is the full Hazus restoration time");
ok(METHOD.impacts.includes("none for data centres") && METHOD.impacts.includes("judgement"), "method impacts: data centres take no Hazus recapture, an AFC judgement (c049)");
ok(PAGES.method.includes("recapture factors (none for data centres: an AFC judgement)"), "public method page: the sources line says data centres take no recapture (c049)");
ok(HAZARDS.find((h) => h.id === "coastal_flood").impact.includes("within 0.75 degree"), "coastal flooding impact text: standard can come from within 0.75 degree");
ok(![...METHOD.limits, METHOD.impacts, md].some((s) => s.includes(EM_DASH)), "method texts and text client report: no em dash");
ok(md.includes("not the flood scores") && md.includes("Wind is tropical cyclones only"), "text client: protection does not change scores; wind is tropical cyclones only");
console.log("ok   method and limits wording");

// ---------------------------------------------------------------- the texts say temperature rise is not counted (c042)
{
  const t0 = passed;
  // the PDF's text: inflate each stream, take the hex strings the text operators show, and drop the spaces (lines wrap)
  const pdfBytes = Buffer.from(pdf), pdfLatin = pdfBytes.toString("latin1");
  let pdfText = "";
  for (const m of pdfLatin.matchAll(/stream\r?\n/g)) {
    const end = pdfLatin.indexOf("endstream", m.index + m[0].length);
    let raw; try { raw = inflateSync(pdfBytes.subarray(m.index + m[0].length, end)); } catch { continue; }
    for (const s of raw.toString("latin1").matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)) pdfText += Buffer.from(s[1], "hex").toString("latin1");
  }
  pdfText = pdfText.replace(/\s+/g, "");
  ok(METHOD.scale.includes("temperature rise (background warming)") && METHOD.scale.includes("not counted"), "method scale: temperature rise is left out of the overall score");
  ok(md.includes("overall score is its worst hazard, leaving out temperature rise and sea level rise (shown as indicators)"), "text report: the opening says temperature rise is left out");
  const why = (md.split("## Why the High and Very high scores")[1] || "").split("\n## ")[0];
  ok(why.includes("Heat 5 Very high") && !why.includes("Warming"), "text report: the Why list names heat and has no Warming entry");
  ok(/\| Asset \|[^\n]*\| Warming \|/.test(md), "text report: the hazard score table keeps its Warming column");
  ok(A.P05.scores.temperature_rise.ssp585_2050.score >= 4, "Phoenix: Warming is High or above in 2050 SSP5-8.5, so the lists leave out a real High score");
  const phoenix = res.compact.assets.find((a) => a.name === "Phoenix logistics hub").high_hazards_2050_ssp585;
  ok(phoenix.includes("Extreme heat") && res.compact.assets.every((a) => !(a.high_hazards_2050_ssp585 || []).includes("Temperature rise")), "compact result: high_hazards_2050_ssp585 has no Temperature rise");
  ok(res.compact.note.includes("Temperature rise and sea level rise are shown in the card but not counted in the overall score or in high_hazards_2050_ssp585"), "compact result: the note says temperature rise is not counted");
  ok(csv.includes("leaving out temperature rise (Warming) and sea level rise (Sea level), which are shown but not counted"), "CSV footer: temperature rise is left out of the overall score");
  ok(pdfText.includes("leavingouttemperatureriseandsealevelrise(shownasindicators)"), "PDF opening paragraph: temperature rise is left out of the overall score");
  const method = PAGES.method.replace(/\s+/g, " ");
  ok(method.includes("The five-band scale, the use of the highest hazard as the overall score, the split into acute and chronic hazards and the scenario set"), "methodology page: the line about the highest hazard is as before");
  ok(method.includes("Temperature rise is shown as an indicator and left out of the overall score. This is AFC's choice (December 2026), not taken from a published method"), "methodology page: says the exclusion is AFC's choice");
  ok(method.includes("leaving out two indicators, which are scored and shown but not counted: temperature rise (background warming)"), "methodology page: the scale sentence says temperature rise is left out");
  console.log(`ok   temperature rise is not counted: ${passed - t0} text checks`);
}
// ---------------------------------------------------------------- demo page for the website
const demo = await serveDemo(new Request("https://x/demo"), env, "https://x");
const demoHtml = await demo.text();
ok(demo.status === 200 && /text\/html/.test(demo.headers.get("content-type")), "/demo answers with HTML");
ok(SAMPLE_ASSETS.length === 12 && SAMPLE_ASSETS.every((a) => (demoHtml.includes(JSON.stringify(a.name)))), "/demo holds all 12 sample assets");
ok(demoHtml.includes('"ssp585_2100"') && demoHtml.includes('"rcp85_2100"'), "/demo carries every scenario and year");
console.log("ok   demo page: sample portfolio in the card");

// ---------------------------------------------------------------- the card's flood layer (POST /api/flood-window, and the drawing rules in charts.js)
{
  const N = 41, PER = N * N, MID = 20, I100 = GRIDS.flood.rps.indexOf(100);
  const reader = new Reader(env);
  const FAM = [["river", "river_flood", "r"], ["coastal", "coastal_flood", "c"]];                     // reply field, hazard id, tile family
  const windowOf = async (lat, lon) => {                                                              // the route's reply, bytes decoded
    const j = await (await post("/api/flood-window", { lat, lon })).json();
    return { ...j, river: Buffer.from(j.river, "base64"), coastal: Buffer.from(j.coastal, "base64") };
  };
  const bandOfByte = (v, b) => (v >= 1 && v <= 254 ? (v >= b[2] ? 5 : v >= b[1] ? 4 : 3) : 0);        // the score's depth bands, on a byte
  const norm = (lon) => ((((lon + 180) % 360) + 360) % 360) - 180;                                    // as Reader.cell
  const wins = {};
  for (const a of res.full.assets) wins[a.ref] = await windowOf(a.location.latitude, a.location.longitude);

  // 1. P02 Rotterdam: the worked example's geometry, and the raw window's centre bytes are the depths of the asset's own square
  // (for the river, the depths the score reads; a coastal depth is floodPoint's reading of the squares round it, c283)
  const w1 = await reader.floodWindow(51.952, 4.045, 20);
  eq([w1.r0, w1.c0, w1.n, w1.river.length, w1.coastal.length], [4545, 22065, 41, 11767, 11767], "flood window P02: first row, first column, width and bytes per family");
  ok(Math.abs(w1.north - 52.125) < 1e-9 && Math.abs(w1.west - 3.875) < 1e-9, `flood window P02: north-west corner ${w1.north}, ${w1.west}`);
  const pt = { r: (await reader.floodPoint(51.952, 4.045)).r, c: await reader.floodAt("c", w1.r, w1.c) };
  let bad = 0;
  for (const [fam, , k] of FAM) w1.layers.forEach((name, li) => {
    const d = pt[k][name][I100];
    if (w1[fam][li * PER + MID * N + MID] !== (d == null ? 255 : Math.round(d * 10))) bad++;
  });
  eq(bad, 0, "flood window P02: centre byte of all 7 layers equals the depth floodPoint reads (river) and floodAt reads (coastal)");
  for (const [fam, id] of FAM) {
    console.log(`     P02 ${fam} centre bytes (dm): ` + w1.layers.map((name, li) => `${name}=${w1[fam][li * PER + MID * N + MID]}`).join(" "));
    console.log(`     P02 ${id} scores: ` + ["today", "ssp245_2030", "ssp245_2050", "ssp245_2100", "ssp585_2030", "ssp585_2050", "ssp585_2100"]
      .map((h) => `${h}[${viewOf(HORIZONS.find((x) => x.id === h)).flood}] ${A.P02.scores[id][h].score} (${A.P02.scores[id][h].value} m)`).join("; "));
  }

  // 2. The map and the score agree: 12 assets x 19 horizons x 2 families
  let agree = 0, total = 0;
  for (const a of res.full.assets) {
    // the ring is floodAround's, of the raw squares: the route's middle coastal square is the depth the score read (c283)
    const raw = await reader.floodWindow(a.location.latitude, a.location.longitude, 20);
    for (const [fam, id] of FAM) for (const h of HORIZONS) {
      const win = wins[a.ref], s = a.scores[id][h.id], li = win.layers.indexOf(win.views[h.id].layer), at = (i, j) => win[fam][li * PER + i * N + j];
      const near = (i, j) => raw[fam][li * PER + i * N + j];
      const ring = [-1, 0, 1].some((di) => [-1, 0, 1].some((dj) => near(MID + di, MID + dj) >= 1 && near(MID + di, MID + dj) <= 254));
      const centre = bandOfByte(at(MID, MID), win.bands_dm);
      const good = s.score >= 3 ? centre === s.score : s.score === 2 ? centre === 0 && ring : !ring;
      total++; if (good) agree++; else console.log(`     disagree: ${a.ref} ${id} ${h.id} score ${s.score}, centre band ${centre}, ring wet ${ring}`);
    }
  }
  eq([agree, total], [456, 456], "flood window: the centre byte and the 3 x 3 ring give the scored band for every asset, view and family");

  // 3. The views come from viewOf
  const v0 = wins.P02.views;
  ok(Object.keys(v0).length === 19 && HORIZONS.every((h) => v0[h.id].layer === viewOf(h).flood && JSON.stringify(v0[h.id].notes) === JSON.stringify(viewOf(h).notes)),
    "flood window: views[h].layer is viewOf(h).flood and the notes are viewOf(h).notes for all 19 horizons");
  eq(v0.ssp126_2100, { layer: "45_2080", notes: ["Flood maps: no low-emissions run, RCP4.5 shown", "Flood maps: 2080 shown for 2100"] }, "flood window: SSP1-2.6 in 2100 reads 45_2080 and says both things");
  eq(v0.today, { layer: "hist", notes: [] }, "flood window: Today reads the baseline");

  // 4. Edges: the poles, the antimeridian, and a place with no tile
  const north = await reader.floodWindow(89.95, 10, 20);
  ok(north.r0 < 0, `flood window at 89.95: the window starts above row 0 (r0 ${north.r0})`);
  let seaRows = true;
  for (const fam of ["river", "coastal"]) for (let li = 0; li < 7; li++) for (let i = 0; i < -north.r0; i++) for (let j = 0; j < N; j++) if (north[fam][li * PER + i * N + j] !== 255) seaRows = false;
  ok(seaRows, "flood window at 89.95: every row past the pole is 255");
  const sq = floodSquares(north, "river").features.concat(floodSquares(north, "coastal").features);
  ok(sq.every((f) => north.r0 + f.properties.i >= 0 && Math.max(...f.geometry.coordinates[0].map((p) => p[1])) <= 90 + 1e-9), "flood squares at 89.95: none north of 90 degrees");
  const am = await reader.floodWindow(-17.004, 179.99, 20);
  eq([am.river.length, am.coastal.length, (am.c0 + 40) % 43200], [7 * PER, 7 * PER, 18], "flood window at 179.99: 41 x 41 bytes per layer, and the last column is grid column 18");
  let wrapped = 0;
  for (const [fam, , k] of FAM) for (let i = 0; i < N; i++) {
    const at18 = await reader.floodAt(k, am.r0 + i, 18);
    am.layers.forEach((name, li) => { const d = at18[name][I100]; if (am[fam][li * PER + i * N + 40] === (d == null ? 255 : Math.round(d * 10))) wrapped++; });
  }
  eq(wrapped, 2 * N * 7, "flood window at 179.99: column j = 40 holds the bytes floodAt reads at grid column 18 (the arithmetic floodAround uses)");
  ok(Math.abs(floodSquare(am, 0, 40)[0] - 180.15) < 1e-9, "flood window at 179.99: the last column is drawn from 180.15 degrees, not wrapped");
  // The window at 179.99 holds no depth (only dry, sea and no-data cells), so also find one near 180 degrees that has water: the
  // first cell with a 1-in-100-year depth within 10 columns of the antimeridian, in tile row 53 (Fiji), river or coastal.
  let edge = null;
  const edgeCols = [...Array(10).keys()].map((c) => 43190 + c).concat([...Array(10).keys()]);
  for (const k of ["c", "r"]) for (let r = 53 * 240; r < 54 * 240 && !edge; r++) for (const c of edgeCols) {
    const at = await reader.floodAt(k, r, c);
    if (Object.values(at).some((d) => d[I100] > 0)) { edge = [90 - (r + 0.5) / 120, norm((c + 0.5) / 120 - 180)]; break; }
  }
  ok(edge, "flood window near 180 degrees: a cell with water was found to test the wrap with");
  if (edge) wins.EDGE = await windowOf(edge[0], edge[1]);
  // Every byte of a window is what floodAt reads at that cell (rows past the poles are 255; columns wrap). In a window the route
  // sent, for the point `sent` ([lat, lon]), the middle coastal byte is instead the depth floodPoint reads there (c283).
  const crossCheck = async (win, sent) => {
    const read = sent && await reader.floodPoint(...sent);
    let good = 0;
    for (const [fam, , k] of FAM) for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const rr = win.r0 + i, cc = (((win.c0 + j) % 43200) + 43200) % 43200;
      const at = read && k === "c" && i === MID && j === MID ? read.c : rr < 0 || rr >= 21600 ? null : await reader.floodAt(k, rr, cc);
      win.layers.forEach((name, li) => { const d = at ? at[name][I100] : null; if (win[fam][li * PER + i * N + j] === (d == null ? 255 : Math.round(d * 10))) good++; });
    }
    return good;
  };
  eq([await crossCheck(wins.P02, [A.P02.location.latitude, A.P02.location.longitude]), await crossCheck(am), await crossCheck(north)], [2 * 7 * PER, 2 * 7 * PER, 2 * 7 * PER],
    "flood window: every byte at P02, at 179.99 and at 89.95 equals what floodAt reads at the same cell (the route's middle coastal byte: floodPoint)");
  if (edge) {
    const wetBytes = [wins.EDGE.river, wins.EDGE.coastal].reduce((t, b) => t + b.filter((v) => v >= 1 && v <= 254).length, 0);
    ok(wetBytes > 0, `flood window near 180 degrees (${edge[0].toFixed(4)}, ${edge[1].toFixed(4)}): holds ${wetBytes} depth bytes`);
    console.log(`     flood window near 180 degrees: centre ${edge[0].toFixed(4)}, ${edge[1].toFixed(4)}, ${wetBytes} depth bytes (1 to 254) in the 2 x 7 x 1,681`);
    eq(await crossCheck(wins.EDGE, edge), 2 * 7 * PER, "flood window near 180 degrees: every byte equals what floodAt reads at the same cell (the middle coastal byte: floodPoint)");
  }
  const none = await reader.floodWindow(30, -40, 20);
  ok(none.river.every((b) => b === 0) && none.coastal.every((b) => b === 0), "flood window with no tile (mid-Atlantic): all zeros, no error");

  // 5. The route
  const url = "https://x/api/flood-window";
  const call = (init) => handleApi("/api/flood-window", new Request(url, init), env, "https://x");
  const send = (body) => call({ method: "POST", headers: { "Content-Type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });
  eq((await call({ method: "GET" })).status, 405, "flood window route: GET answers 405");
  eq([(await send({ lat: "x" })).status, (await send({ lat: 91, lon: 0 })).status, (await send({ lat: 10, lon: 181 })).status, (await send({ lat: 10 })).status, (await send("not json")).status], [400, 400, 400, 400, 400],
    "flood window route: a bad or missing coordinate answers 400");
  eq((await send({ lat: 10, lon: 10, pad: "x".repeat(2000) })).status, 400, "flood window route: a body over 1 kB answers 400");
  eq((await call({ method: "OPTIONS" })).status, 204, "flood window route: the preflight answers 204");
  let puts = 0;
  const spyEnv = fakeEnv(); const put = spyEnv.EXPORTS.put; spyEnv.EXPORTS.put = async (...x) => { puts++; return put(...x); };
  const t5 = Date.now();
  const good = await handleApi("/api/flood-window", new Request(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lat: 51.952, lon: 4.045 }) }), spyEnv, "https://x");
  const ms5 = Date.now() - t5, text5 = await good.text(), j5 = JSON.parse(text5);
  ok(good.status === 200 && good.headers.get("cache-control") === "no-store" && good.headers.get("access-control-allow-origin") === "*", "flood window route: 200, no-store, CORS");
  ok(text5.length < 40000, `flood window route: reply is ${text5.length} characters (under 40 kB)`);
  eq(j5.bands_dm, [1, Math.round(FLOOD_DEPTH_BANDS_M[4] * 10), Math.round(FLOOD_DEPTH_BANDS_M[5] * 10)], "flood window route: bands_dm come from FLOOD_DEPTH_BANDS_M");
  eq(j5.bands_dm, [1, 5, 15], "flood window route: bands_dm are [1, 5, 15]");
  eq([j5.n, j5.rp, j5.scale, j5.nodata, j5.ring, j5.layers.length], [41, 100, 10, 255, 1, 7], "flood window route: window, return period, scale, no-data byte, ring and layers");
  eq(puts, 0, "flood window route: nothing is written to the EXPORTS store");
  console.log(`     flood window route: ${text5.length} characters, ${ms5} ms in Node (P02: 8 tile requests, 2 of them for tiles that do not exist)`);

  // 6. Unchanged: the score's depth bands (read through scoreLocation), the tool and the CSP lists
  const synth = (d, near) => {
    const fl = { r: {}, c: {} }, f1 = {};
    for (const n of GRIDS.flood.layers) { fl.r[n] = [0, 0, 0, 0, d, 0]; fl.c[n] = [0, 0, 0, 0, d, 0]; f1[`riv_${n}`] = near; f1[`coast_${n}`] = near; }
    return scoreLocation(null, fl, f1, f1, { cls: I.assetClass("Office"), region: "EU", protRiv: 0, protCoast: 0 });
  };
  eq([0, 0.1, 0.4, 0.5, 1.4, 1.5].map((d) => synth(d, 0).river_flood.today.score), [1, 3, 3, 4, 4, 5], "flood score bands at 0, 0.1, 0.4, 0.5, 1.4 and 1.5 m are unchanged");
  eq([synth(0, 0.2).river_flood.today.score, synth(1.5, 0).coastal_flood.ssp585_2100.score], [2, 5], "flood score: a wet square within 1 km is band 2; 1.5 m in 2100 is band 5");
  eq(FLOOD_DEPTH_BANDS_M, { 4: 0.5, 5: 1.5 }, "FLOOD_DEPTH_BANDS_M holds the score's two depths");
  eq(card._meta.ui.csp, { connectDomains: ["https://x", "https://tiles.openfreemap.org"], resourceDomains: ["https://x", "https://tiles.openfreemap.org"] }, "card CSP (MCP Apps): own origin and base map only, as before");
  eq(card._meta["openai/widgetCSP"].resource_domains, ["https://x", "https://tiles.openfreemap.org"], "card CSP (ChatGPT): resource domains unchanged");

  // 7. Colour and popup
  const C = ["#FEE08B", "#FC8D59", "#D73027"], CLEAR = "rgba(0,0,0,0)";
  const fill = floodFill("k", C);
  const stops = fill.filter((x, i) => i >= 3 && i % 2 === 1);
  eq(stops, [0.5, 4.5, 14.5, 254.5], "floodFill: stops sit half a decimetre below each band, and at 254.5");
  ok(stops.every((s) => !Number.isInteger(s)), "floodFill: no stop is a whole number, so no byte equals a stop");
  const replay = (expr, v) => { let out = expr[2]; for (let i = 3; i < expr.length; i += 2) if (expr[i] < v) out = expr[i + 1]; return out; };
  let colourOk = 0;
  for (let v = 0; v <= 255; v++) {
    const want = v === 0 || v === 255 ? CLEAR : v / 10 >= FLOOD_DEPTH_BANDS_M[5] ? C[2] : v / 10 >= FLOOD_DEPTH_BANDS_M[4] ? C[1] : C[0];
    if (replay(fill, v) === want) colourOk++;
  }
  eq(colourOk, 256, "floodFill: every byte 0 to 255 gets the colour of its score band (0 and 255 clear)");
  eq([replay(fill, 4), replay(fill, 5), replay(fill, 14), replay(fill, 15), replay(fill, 254), replay(fill, 255)], [C[0], C[1], C[1], C[2], C[2], CLEAR], "floodFill: the edges 4 | 5, 14 | 15 and 254 | 255");
  eq(floodFill("k", C, [1, Math.round(FLOOD_DEPTH_BANDS_M[4] * 10), Math.round(FLOOD_DEPTH_BANDS_M[5] * 10)]), fill, "floodFill: the bands from the reply give the same expression");
  let tipOk = 0;
  for (let v = 0; v <= 255; v++) {
    const t = floodTip(v, "river", "2050, SSP5-8.5", "RCP8.5 map");
    if (v === 0 || v === 255 ? t === null : t.startsWith(v === 254 ? "At least 25.4 m deep" : (v / 10).toFixed(1) + " m deep")) tipOk++;
  }
  eq(tipOk, 256, "floodTip: null for 0 and 255, otherwise the depth (254 is at least 25.4 m)");
  eq(floodTip(7, "river", "2050, SSP5-8.5", "RCP8.5 map"), "0.7 m deep in a 1-in-100-year river flood (2050, SSP5-8.5; RCP8.5 map)", "floodTip: the wording of the worked example");
  const syn = { n: 3, r0: 100, c0: 100, res: 1 / 120, north: 52, west: 4, layers: GRIDS.flood.layers, river: new Uint8Array(7 * 9), coastal: new Uint8Array(7 * 9) };
  syn.river[0 * 9 + 1 * 3 + 1] = 12; syn.river[5 * 9 + 1 * 3 + 1] = 255;                                 // hist 12, 85_2050 sea or no data
  const synSq = floodSquares(syn, "river");
  eq(synSq.features.length, 1, "floodSquares: a square 12 in one layer and 255 in another is kept (and dry squares are not)");
  eq([synSq.features[0].properties.hist, synSq.features[0].properties["85_2050"], replay(floodFill("85_2050", C), 255), replay(floodFill("hist", C), 12)], [12, 255, CLEAR, C[1]],
    "floodSquares: the byte of each layer is a property, and 255 in the layer on view is left clear");
  eq(floodSquares({ ...syn, r0: -2 }, "river").features.length, 0, "floodSquares: a row above row 0 is skipped, whatever its bytes (the wet square is row -1)");

  // 8. Placement
  const inSquare = (sqr, lat, lon) => { const [w, s, e, n] = sqr, x = norm(lon); return w <= x && x < e && s < lat && lat <= n; };
  const cases = res.full.assets.map((a) => [a.ref, a.location.latitude, a.location.longitude]).concat([["AM", -17.004, 179.99], ["L180", 10, 180]], edge ? [["EDGE", edge[0], edge[1]]] : []);
  let placed = 0;
  for (const [ref, lat, lon] of cases) { wins[ref] = wins[ref] || await windowOf(lat, lon); if (inSquare(floodSquare(wins[ref], 20, 20), lat, lon)) placed++; }
  eq(placed, cases.length, "placement: square (20, 20) holds the asset for the 12 sample assets, (-17.004, 179.99), longitude 180 and the wet cell near 180");
  for (const ref of edge ? ["P02", "AM", "EDGE"] : ["P02", "AM"]) {
    const win = wins[ref], g = GRIDS.flood;
    let at = 0, edgesE = 0, edgesS = 0, corners = 0;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const [w, s, e, n] = floodSquare(win, i, j), cell = Reader.cell(g, (n + s) / 2, (w + e) / 2);
      if (cell.r === win.r0 + i && cell.c === (((win.c0 + j) % g.cols) + g.cols) % g.cols) at++;
      if (j < N - 1 && Math.abs(e - floodSquare(win, i, j + 1)[0]) < 1e-9) edgesE++;
      if (i < N - 1 && Math.abs(s - floodSquare(win, i + 1, j)[3]) < 1e-9) edgesS++;
    }
    eq([at, edgesE, edgesS], [PER, N * (N - 1), N * (N - 1)], `placement ${ref}: all 1,681 squares read back as their own cell, and neighbours share edges`);
    for (const fam of ["river", "coastal"]) for (const f of floodSquares(win, fam).features) {
      const [w, s, e, n] = floodSquare(win, f.properties.i, f.properties.j);
      if (JSON.stringify(f.geometry.coordinates[0]) === JSON.stringify([[w, s], [e, s], [e, n], [w, n], [w, s]]) && Object.keys(f.properties).length === 2 + 7) corners++;
    }
    const polygons = floodSquares(win, "river").features.length + floodSquares(win, "coastal").features.length;
    ok(corners === polygons && (ref === "AM" || polygons > 0), `placement ${ref}: every polygon has floodSquare's corners and all 7 layer bytes (${corners} of ${polygons} polygons)`);
  }
  console.log(`ok   flood layer: window, route, colours, popups and placement (agreement ${agree} of ${total}, placement ${PER} of ${PER})`);

  // The tile set the tests and dev:slim use holds every tile a 41 x 41 window touches (scripts/tile-set.mjs)
  const pts = testPoints(), have = new Set(tilesFor(pts)), g = GRIDS.flood;
  const need = new Set(), old = new Set();
  for (const [lat, lon] of pts) {
    const { r0, c0, n } = floodWindowGeometry(lat, lon, 20);
    const ty = new Set(), tx = new Set();
    for (let i = 0; i < n; i++) if (r0 + i >= 0 && r0 + i < g.rows) ty.add(Math.floor((r0 + i) / g.tile));
    for (let j = 0; j < n; j++) tx.add(Math.floor((((c0 + j) % g.cols) + g.cols) % g.cols / g.tile));
    for (const a of ty) for (const b of tx) for (const fam of ["r", "c"]) need.add(`flood/${fam}/${a}-${b}`);
    for (const dr of [-12, 0, 12]) for (const dc of [-12, 0, 12]) {                                     // the set before this change
      const fr = Math.floor((90 - lat) * 120) + dr, fc = ((Math.floor((lon + 180) * 120) + dc) % 43200 + 43200) % 43200;
      for (const fam of ["r", "c"]) old.add(`flood/${fam}/${Math.floor(fr / 240)}-${Math.floor(fc / 240)}`);
    }
  }
  const missing = [...need].filter((t) => !have.has(t)), added = [...have].filter((t) => t.startsWith("flood/") && !old.has(t));
  eq(missing, [], "tile set: every tile a 41 x 41 window touches is in the test tile set");
  console.log(`ok   tile set: ${pts.length} test points, ${have.size} tiles (${[...have].filter((t) => t.startsWith("flood/")).length} flood), ${added.length} flood tiles added by radius 20: ${added.join(" ")}`);

  // The card compiles: its scripts parse (the browser check runs them)
  const cardHtml = appHtml("https://x");
  let syntax = "";
  const scripts = [...cardHtml.matchAll(/<script>([^]*?)<\/script>/g)].map((m) => m[1]);
  for (const s of scripts) { try { new Function(s); } catch (e) { syntax = e.message; } }
  ok(scripts.length >= 3 && !syntax, `the card's scripts parse: ${syntax || scripts.length + " scripts"}`);
  ok(["/api/flood-window", "/api/hazard-window", "data-layer", "data-step", "mb-year", "mb-own", "cells", "frame-asset", "frame-ring", "frame-far", "frame-edge"].every((s) => cardHtml.includes(s)), "the card carries the map bar, both route calls and the five map layers");
  ok(!/<span>Horizon<\/span>|data-flood|fl-year|flood-cells|floodbar/.test(cardHtml) && cardHtml.includes('<div class="controls"><span>Show</span>') && (cardHtml.match(/id="mb-year"/g) || []).length === 1,
    "the card: the top row has only Show, there is one year slider, and the old flood bar ids are gone");
  console.log("ok   card: scripts parse, map bar and layers present");
}

// The asset popup follows the view (browser check, 8 Dec 2026: Rotterdam's popup kept "2100, SSP5-8.5" after the card
// moved to 2030 RCP4.5). The card's own popup functions run here against a stand-in map and popup.
{
  const src = readFileSync(new URL("../src/app.html", import.meta.url), "utf8");
  const fnSrc = (name) => {
    const one = src.match(new RegExp(`^  function ${name}\\(.*\\}$`, "m"));
    if (one) return one[0];
    const m = src.match(new RegExp(`^  function ${name}\\([^]*?^  \\}$`, "m"));
    return m ? m[0] : "";
  };
  const names = ["updateMarkers", "refreshPopup", "closePopup", "showPopup"];
  const body = names.map(fnSrc);
  ok(body.every(Boolean), `popup: the card has ${names.join(", ")}`);
  class FakePopup {
    constructor() { this.open = false; this.html = ""; }
    setLngLat() { return this; } setHTML(h) { this.html = h; return this; } addTo() { this.open = true; return this; }
    remove() { this.open = false; return this; } isOpen() { return this.open; }
  }
  const labels = { ssp585_2100: "2100, SSP5-8.5", rcp45_2030: "2030, RCP4.5" };
  const S = { horizon: "ssp585_2100", result: { assets: [{ i: 0, name: "Rotterdam port", location: { latitude: 51.95, longitude: 4.14 },
    overall: { ssp585_2100: { score: 5 }, rcp45_2030: { score: 3 } } }] } };
  const BANDS = [null, { label: "Very low" }, { label: "Low" }, { label: "Medium" }, { label: "High" }, { label: "Very high" }];
  const make = new Function("S", "BANDS", "horizon", "esc", "maplibregl", "map", "geojson", "sizeKey", "lay", "hz", "popupOptions",
    "var popup = null, popupFor = null;\n" + body.join("\n") +
    "\nreturn { updateMarkers: updateMarkers, showPopup: showPopup, closePopup: closePopup, popup: function () { return popup; } };");
  const lay = { id: "off" };
  const c = make(S, BANDS, (id) => ({ label: labels[id] }), (x) => String(x), { Popup: FakePopup },
    { getSource: () => ({ setData() {} }) }, () => ({}), () => {}, lay, () => ({ short: "Heat" }), (o) => o);
  c.showPopup(S.result.assets[0]);
  ok(c.popup().html.includes("Very high overall, 2100, SSP5-8.5"), `popup: opens on the view on show: ${c.popup().html}`);
  S.horizon = "rcp45_2030"; c.updateMarkers();
  ok(c.popup().isOpen() && c.popup().html.includes("Medium overall, 2030, RCP4.5") && !c.popup().html.includes("2100"),
    `popup: a change of year and scenario redraws it: ${c.popup().html}`);
  c.popup().remove(); S.horizon = "ssp585_2100"; c.updateMarkers();
  ok(!c.popup().isOpen(), "popup: one the user closed stays closed when the view changes");
  S.horizon = "ssp585_2100"; lay.id = "extreme_heat"; S.result.assets[0].scores = { extreme_heat: { ssp585_2100: { score: 4 } } }; c.showPopup(S.result.assets[0]);
  ok(c.popup().html.includes("High heat, 2100, SSP5-8.5; Very high overall") && !c.popup().html.includes("High overall"), `popup: with a hazard on it gives the hazard's band, then the overall one: ${c.popup().html}`);
  S.result.assets[0].scores = { extreme_heat: { ssp585_2100: null } }; c.showPopup(S.result.assets[0]);
  ok(c.popup().html.includes("No heat score, 2100, SSP5-8.5; Very high overall"), `popup: a hazard with no score says so: ${c.popup().html}`);
  lay.id = "off";
  c.showPopup(S.result.assets[0]); S.result = { assets: [] }; c.updateMarkers();
  ok(c.popup() === null, "popup: closes when its asset has gone from the result");
  ok(/closePopup\(\)/.test(fnSrc("setResult")), "popup: a new screening closes the old asset's popup");
  console.log("ok   card: the asset popup follows the year and scenario, and closes with a new screening");

  // The climate change part is signed (c015): a small negative part prints as 0.0%, not -0.0% (code-r0 MINOR); the asset box has no two brackets in a row
  const fmtP = new Function(fnSrc("fmtP") + "\nreturn fmtP;")();
  eq([fmtP(-0.004, 1), fmtP(-2.94, 1), fmtP(0.755, 1), fmtP(0, 1), fmtP(0.004, 1), fmtP(-0.0004, 3), fmtP(null, 1)], ["0.0%", "-2.9%", "0.8%", "0.0%", "<0.1%", "0.000%", "–"],
    "card: fmtP prints a negative part that rounds to zero without the minus sign, and keeps the sign otherwise");
  ok(!src.includes("' (' + fmtN(pv.value_2050)") && src.includes("'; ' + fmtN(pv.value_2050) + ' / ' + fmtN(pv.value_2100) + ' incl. disruption'"),
    "card: the asset box puts a semicolon, not a second bracket, before the money figures");
}

// ---------------------------------------------------------------- river flood at 90 m (JRC/CEMS v2.1.2)
// The 90 m maps come from the R2 binding FLOOD_JRC. Here it is an in-memory stand-in holding synthetic tiles, so nothing
// below needs the real ones (a session checks those against the GeoTIFFs). Without the binding every other test is unchanged.
{
  const near = (got, want, tol, msg) => ok(got.length === want.length && got.every((x, i) => Math.abs(x - want[i]) < tol),
    `${msg}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  const R = I.FLOOD_RPS, J = [0.2, 0.4, 0.7, 0.8, 0.9, 1.1, 1.4];
  const Ah = [0.3, 0.6, 0.9, 1.2, 1.8, 2.6], As = [0.4, 0.8, 1.1, 1.4, 2.0, 2.6];       // the worked example (test values, not measured depths)
  const todayOf = (jj) => R.map((r) => I.jrcDepthAt(r, jj));

  // 1. jrcDepthAt: rules 1 and 2
  const dToday = todayOf(J);
  near(dToday, [0.030328294967, 0.126926374074, 0.2, 0.473058760790, 0.9, 1.4], 1e-9, "jrcDepthAt: today's depths at 2, 5, 10, 25, 100 and 1000 years");
  near([I.jrcDepthAt(1.5, J), I.jrcDepthAt(1, J), I.jrcDepthAt(50, J), I.jrcDepthAt(2000, J)], [0, 0, 0.7, 1.4], 1e-9, "jrcDepthAt: nothing at 1.5 years or less, the map's value at 50, the 500-year depth beyond");
  near([I.jrcDepthAt(50, [0.2, 0.4, 0.3, 0.8, 0.9, 1.1, 1.4])], [0.4], 1e-9, "jrcDepthAt: runs that cross are made non-decreasing (0.3 after 0.4 is read as 0.4)");

  // 2. shiftedRp and jrcRiverDepths: rule 3
  const fut = I.jrcRiverDepths(J, Ah, As);
  near(fut.rho, [2.714417616595, 7.937005259841, 18.420157493202, 39.685026299205, 177.827941003892, 1000], 1e-9, "jrcRiverDepths: the return periods read for 2050, SSP5-8.5");
  near(fut.depths, [0.062527654670, 0.175642124691, 0.376257079318, 0.624352920263, 1.066096404744, 1.4], 1e-9, "jrcRiverDepths: the worked example's future depths");
  near([I.shiftedRp(2, 0.4, Ah)], [2.714417616595], 1e-9, "shiftedRp: one return period");
  const drier = I.jrcRiverDepths(J, Ah, [0.4, 0.8, 1.1, 1.4, 1.5, 2.6]), wetter = I.jrcRiverDepths(J, Ah, [0.4, 0.8, 1.1, 1.4, 2.0, 3.0]);
  near([drier.rho[4], drier.depths[4], wetter.rho[5], wetter.depths[5]], [50, 0.7, 1000, 1.4], 1e-9, "jrcRiverDepths: a drier 100-year reads the 50-year map; a deeper 1000-year gets no extra depth");
  const cross = I.jrcRiverDepths(J, Ah, [1.0, 0.1, 0.9, 1.2, 1.8, 2.6]);
  near(cross.rho, [13.572088082975, 13.572088082975, 13.572088082975, 25, 100, 1000], 1e-9, "jrcRiverDepths: crossing Aqueduct depths are made non-decreasing first");
  near(cross.depths, [0.288128539659, 0.288128539659, 0.288128539659, 0.473058760790, 0.9, 1.4], 1e-9, "jrcRiverDepths: crossing case depths");
  const flatAh = [0.3, 0.6, 0.6, 1.2, 1.8, 2.6];
  near([I.jrcRiverDepths(J, flatAh, [0.6, 0.6, 0.6, 1.2, 1.8, 2.6]).depths[0]], [0.126926374074], 1e-9, "jrcRiverDepths: a flat stretch reads the nearest return period of it (5 years)");
  near(I.jrcRiverDepths(J, flatAh, flatAh).rho, R, 1e-12, "jrcRiverDepths: as many years as Aqueduct's own curve gives today's return periods");
  near(I.jrcRiverDepths(J, [0.3, 0.6, 0.5, 1.2, 1.8, 2.6], [0.3, 0.6, 0.5, 1.2, 1.8, 2.6]).depths, dToday, 1e-12, "jrcRiverDepths: a dip in Aqueduct's curve changes nothing");
  const none = I.jrcRiverDepths(J, [0, 0, 0, 0, 0, 0], As);
  near(none.depths, dToday, 1e-12, "jrcRiverDepths: where Aqueduct maps no flood the future equals today");
  ok(none.no_change === true && fut.no_change === false, "jrcRiverDepths: says when there is no 1 km change to carry");
  let seed = 12345;                                                                      // mulberry32, so the draws are the same every run
  const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const draw = (n, step) => Array.from({ length: n }, () => Math.floor(rnd() * 8) * step);   // multiples of a step, so flats and crossings turn up
  let rising = 0, equal = 0;
  for (let k = 0; k < 1000; k++) {
    const j = draw(7, 0.25), ah = draw(6, 0.5), as = draw(6, 0.5), d = I.jrcRiverDepths(j, ah, as).depths, own = I.jrcRiverDepths(j, ah, ah).depths, td = todayOf(j);
    if (d.every((x, i) => i === 0 || x >= d[i - 1] - 1e-12)) rising++;
    if (own.every((x, i) => Math.abs(x - td[i]) < 1e-12)) equal++;
  }
  eq([rising, equal], [1000, 1000], "1,000 random curves: depths never fall as the return period rises, and an unchanged climate gives today's depths");

  // 3. floodImpact on the worked example's depths
  const OFFICE = { cls: I.assetClass("Office"), region: "EU", protection: 0 };
  near([I.floodImpact(dToday, OFFICE).ead, I.floodImpact(fut.depths, OFFICE).ead], [0.016644989393, 0.023614722142], 1e-9, "floodImpact: expected annual damage of the worked example, today and in 2050");

  // 4. The reader, the manifest and rules 4 and 5, on an in-memory FLOOD_JRC
  const JG = GRIDS["flood-jrc"], JP = JG.tile * JG.tile;
  const store = (tiles, log) => ({ async get(key) { log?.push(key); const b = tiles.get(key); return b ? { arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) } : null; } });
  const tileOf = (cells) => {                          // cells: [row, col, seven depth bytes, flag byte] inside one 240 x 240 tile
    const a = new Uint8Array(JP * JG.layers);
    for (const [r, c, d, f] of cells) { d.forEach((b, i) => { a[i * JP + r * JG.tile + c] = b; }); a[7 * JP + r * JG.tile + c] = f; }
    return gzipSync(a);
  };
  const keyOf = (ty, tx) => `${JG.prefix}${ty}-${tx}.bin`;
  const withJrc = (tiles, log) => ({ ...fakeEnv(), FLOOD_JRC: store(tiles, log) });
  eq([JG.grid, JG.version, JG.tile, JG.layers, JG.rps, JG.nodata_means, JG.cover.length], ["flood-jrc", "2.1.2", 240, 8, [10, 20, 50, 75, 100, 200, 500], "dry", 271], "the committed manifest: grid, version, tile, layers, return periods, no-data meaning, 271 boxes");
  // Dhaka P07 (23.7639, 90.4011): row floor((90.0004 - 23.7639) / 0.0008333333356347339) = floor(79,483.80) = 79,483;
  // column floor((90.4011 + 180.0004159) / 0.0008333333356347339) = floor(324,481.82) = 324,481; tile 331-1352, cell (43, 1) in it
  const DH = [23.7639, 90.4011], dh = Reader.jrcCell(...DH);
  eq([dh.r, dh.c, Math.floor(dh.r / 240), Math.floor(dh.c / 240), dh.r % 240, dh.c % 240], [79483, 324481, 331, 1352, 43, 1], "Dhaka P07: the 90 m cell from the manifest's lat0, lon0 and res");
  eq([Reader.jrcCell(0, 179.99), Reader.jrcCell(60, -180).c, Reader.jrcCell(60, 180).c], [null, 0, 0], "a point east of the mosaic's last column is outside and does not wrap to column 0");
  const bare = new Reader(fakeEnv()), bound = new Reader(withJrc(new Map()));
  eq([bare.jrcAvailable(...DH), bound.jrcAvailable(...DH), bound.jrcAvailable(0, 179.99), bound.jrcAvailable(-70, 0)], [false, true, false, false], "jrcAvailable: needs the binding and a point inside a source tile's box");
  eq((await bound.jrcCells(0, 179.99, 11)).cells.length, 0, "jrcCells: no cells east of the mosaic");
  const log = [], dry = await new Reader(withJrc(new Map(), log)).jrcCells(...DH, 11);
  eq([dry.cells.length, dry.cells.every((x) => x.f === 0 && x.d.every((b) => b === 0)), log.sort()], [529, true, [keyOf(331, 1351), keyOf(331, 1352)]], "a missing tile reads dry: 23 x 23 cells from two tiles at Dhaka");
  const tiles = new Map([
    [keyOf(331, 1351), tileOf([[43, 239, [0, 0, 0, 0, 25, 30, 40], 0]])],              // dc = -2 in the neighbouring tile: 2.5 m at RP100, no flag
    [keyOf(331, 1352), tileOf([[43, 4, [0, 0, 0, 0, 200, 200, 200], 2]])],             // dc = +3: 20 m, permanent water
  ]);
  const win = await new Reader(withJrc(tiles)).jrcCells(...DH, 11), cellAt = (dr, dc) => win.cells.find((x) => x.dr === dr && x.dc === dc);
  eq([win.cells.length, cellAt(0, -2).d, cellAt(0, -2).f, cellAt(0, 3).d[4], cellAt(0, 3).f, cellAt(0, 0).f], [529, [0, 0, 0, 0, 25, 30, 40], 0, 200, 2, 0], "the window spans two tiles at a tile edge, and carries each cell's seven depths and flag");
  const own = jrcPick(win, 0);
  eq([own.reason, own.clear.length, own.clear.some((x) => x.f), Math.max(...own.clear.map((x) => x.d[4])), own.J], [undefined, 528, false, 25, [0, 0, 0, 0, 0, 0, 0]],
    "rule 5's window skips the flagged cell, and keeps the wet one in the next tile; the asset's own cell is dry");
  const mk = (fn) => ({ r: 0, c: 0, cells: Array.from({ length: 23 * 23 }, (_, i) => { const dr = Math.floor(i / 23) - 11, dc = (i % 23) - 11, [d, f] = fn(dr, dc); return { dr, dc, d, f }; }) });
  const Z = [0, 0, 0, 0, 0, 0, 0], nb = (dr, dc) => Math.abs(dr) <= 1 && Math.abs(dc) <= 1 && (dr || dc);
  const deep = jrcPick(mk((dr, dc) => (!dr && !dc ? [Z, 2] : dr === 0 && dc === 1 ? [[0, 0, 3, 3, 5, 5, 5], 0] : dr === 1 && dc === 0 ? [[1, 1, 1, 1, 1, 9, 9], 0] : [Z, 0])), 0);
  eq(deep.J, [0.1, 0.1, 0.3, 0.3, 0.5, 0.9, 0.9], "rule 4: a flag-2 cell takes the deepest flag-0 neighbour at each return period");
  eq(jrcPick(mk((dr, dc) => (!dr && !dc ? [Z, 2] : nb(dr, dc) ? [Z, 1] : [Z, 0])), 0).reason, "water", "rule 4: a flag-2 cell with no flag-0 neighbour keeps Aqueduct (water)");
  eq(jrcPick(mk((dr, dc) => (!dr && !dc ? [Z, 4] : nb(dr, dc) ? [Z, 2] : [Z, 0])), 0).reason, "no_data", "rule 4: a flag-4 cell with no flag-0 neighbour keeps Aqueduct (no_data)");
  eq(jrcPick(mk((dr, dc) => (!dr && !dc ? [Z, 1] : [Z, 0])), 0).reason, "spurious", "rule 4: a flag-1 cell keeps Aqueduct (spurious)");
  // The masks as the files hold them: 1 (set) or 255 (the file's nodata, not set), never 0 (S1, 11 December 2026). The builder sets a
  // flag where the mask equals 1, so a window of 255s with two 1s has two flagged cells, not all 529. Here: spurious at (43, 6), water at (45, 2).
  const maskFlag = (spur, water) => (spur === 1 ? 1 : 0) | (water === 1 ? 2 : 0);
  const mcells = [];
  for (let r = 38; r <= 48; r++) for (let c = 0; c <= 12; c++) mcells.push([r, c, r === 41 && c === 4 ? [0, 0, 0, 0, 12, 12, 12] : Z, maskFlag(r === 43 && c === 6 ? 1 : 255, r === 45 && c === 2 ? 1 : 255)]);
  const mwin = await new Reader(withJrc(new Map([[keyOf(331, 1352), tileOf(mcells)]]))).jrcCells(...DH, 11);
  eq(mwin.cells.filter((x) => x.f).map((x) => [x.dr, x.dc, x.f]).sort((a, b) => a[0] - b[0] || a[1] - b[1]), [[0, 5, 1], [2, 1, 2]],
    "masks of 1 and 255: only the cells whose mask is 1 are flagged (255 is the file's no-data, not set)");
  const mpick = jrcPick(mwin, 1.8);
  eq([mpick.reason, mpick.clear.length, Math.max(...mpick.clear.map((x) => x.d[4]))], [undefined, 527, 12],
    "masks of 1 and 255: the asset's cell reads at 90 m, and rule 5's window skips only the two flagged cells");
  const clearDry = mk(() => [Z, 0]);
  eq([jrcPick(clearDry, 1.8).reason, jrcPick(clearDry, 0).reason, jrcPick(clearDry, 0).J], ["not_mapped", undefined, Z], "rule 4: a window dry at RP500 with no flagged cell keeps Aqueduct where Aqueduct is wet, and reads dry where it is dry");
  eq([jrcPick(mk((dr, dc) => (dr === 0 && dc === 5 ? [Z, 2] : [Z, 0])), 1.8).reason, jrcPick(mk((dr, dc) => (dr === 3 && dc === 3 ? [Z, 1] : [Z, 0])), 1.8).reason], [undefined, undefined],
    "rule 4: one flag-2 cell, or one flag-1 cell away from the asset, counts the window as mapped, so the asset reads dry at 90 m");
  eq(jrcPick(mk((dr, dc) => (dr === 4 && dc === 0 ? [[0, 0, 0, 0, 0, 0, 1], 0] : [Z, 0])), 1.8).reason, undefined, "rule 4: a cell wet at RP500 in the window counts the window as mapped");
  eq(jrcPick(mk((dr, dc) => (dr === 4 && dc === 0 ? [[0, 0, 0, 0, 5, 0, 0], 0] : [Z, 0])), 1.8).reason, undefined,
    "rule 4: a cell wet at RP100 but 0 at RP500 in the window counts the window as mapped (the test is the running maximum, not the raw RP500 byte)");
  eq(jrcPick({ r: 0, c: 0, cells: [] }, 0).reason, "outside", "rule 4: no cell for the asset (outside the grid) keeps Aqueduct");
  const rd = new Reader(withJrc(new Map()));
  await rd.point("clim", 51.5, -0.02);
  for (let i = 0; i < 30; i++) await rd.jrcTile(100 + i, 200);
  const held = [...rd.tiles.keys()];
  eq([held.filter((k) => k.startsWith("flood-jrc/")).length, held.filter((k) => k.startsWith("clim/")).length, held.includes("flood-jrc/100-200"), held.includes("flood-jrc/129-200")], [24, 1, false, true],
    "remember: at most 24 flood-jrc tiles, the oldest dropped first, and no climate tile evicted for them");

  // 5. screenPortfolio with the binding. Rotterdam P02: the unit tests read the real Aqueduct tiles, so the river tile of Aqueduct is
  //    swapped for one holding the worked example's depths at the asset's 1 km cell (hist 3, 6, 9, 12, 18, 26 dm; 85_2050 4, 8, 11, 14, 20, 26 dm)
  const RT = [51.952, 4.045], fc = Reader.cell(GRIDS.flood, ...RT), fty = Math.floor(fc.r / 240), ftx = Math.floor(fc.c / 240), fk = (fc.r - fty * 240) * 240 + (fc.c - ftx * 240);
  const aq = new Uint8Array(GRIDS.flood.layers.length * 6 * 240 * 240);
  GRIDS.flood.layers.forEach((name, li) => [3, 6, 9, 12, 18, 26].forEach((b, ri) => { aq[(li * 6 + ri) * 240 * 240 + fk] = name === "85_2050" ? [4, 8, 11, 14, 20, 26][ri] : b; }));
  const swap = (e) => ({ ...e, ASSETS: { fetch: (req) => (new URL(req.url).pathname === `/grids/flood/r/${fty}-${ftx}.bin` ? Promise.resolve(new Response(gzipSync(aq))) : e.ASSETS.fetch(req)) } });
  const rj = Reader.jrcCell(...RT), rtiles = new Map([[keyOf(Math.floor(rj.r / 240), Math.floor(rj.c / 240)), tileOf([[rj.r % 240, rj.c % 240, [2, 4, 7, 8, 9, 11, 14], 0]])]]);
  const asset = { name: "Rotterdam office", latitude: RT[0], longitude: RT[1], type: "Office" };
  const mapRun = await screenPortfolio([asset], swap(withJrc(rtiles)), {}), plainRun = await screenPortfolio([asset], swap(fakeEnv()), {});
  const mapped = mapRun.assets[0], plain = plainRun.assets[0], river = (a, h) => a.scores.river_flood[h];
  near([river(mapped, "today").impact.ead_unprotected, river(mapped, "ssp585_2050").impact.ead_unprotected], [0.016644989393, 0.023614722142], 1e-9, "screenPortfolio with the binding: river damage equals the worked example, today and in 2050 under SSP5-8.5");
  eq([river(mapped, "today").score, river(mapped, "today").value, river(mapped, "ssp585_2050").score, river(mapped, "ssp585_2050").value], [4, 0.9, 4, 1.1], "screenPortfolio with the binding: river score and depth, today (0.9 m) and 2050 (1.066 m, shown 1.1)");
  ok(river(plain, "today").impact.ead_unprotected > 0.05 && river(plain, "today").value === 1.8, "screenPortfolio without the binding: Aqueduct's own depths (1.8 m at 100 years)");
  const built = buildResult(mapRun, "2026-12-11").full.assets[0], builtPlain = buildResult(plainRun, "2026-12-11").full.assets[0];
  eq([built.region.river_map, built.region.river_map_reason, builtPlain.region.river_map, builtPlain.region.river_map_reason], ["JRC 90 m", undefined, "Aqueduct 1 km", "no_tiles"], "region: which map the river flood used, and why not the 90 m one");
  ok(buildResult(mapRun, "2026-12-11").full.attribution === ATTRIBUTION && ATTRIBUTION.includes("River flood depths today, where the 90 m map is used: Baugh et al. (2024), JRC, Copernicus Emergency Management Service, CC BY 4.0, modified."), "attribution carries the JRC credit");
  eq(JSON.stringify(mapped.scores.coastal_flood), JSON.stringify(plain.scores.coastal_flood), "screenPortfolio with the binding: coastal flood results and notes equal those without it");
  eq(mapped.scores.sea_level_rise.today, plain.scores.sea_level_rise.today, "screenPortfolio with the binding: sea level rise unchanged");
  ok(!(river(plain, "ssp585_2050").notes || []).some((n) => /River flood:/.test(n)), "no per-asset note without the binding");

  // Dhaka P07: Aqueduct has no river flood at its 1 km cell, so no change is carried; the window holds a wet cell in the next tile
  const dhRun = await screenPortfolio([{ name: "Dhaka", latitude: DH[0], longitude: DH[1], type: "Office" }], withJrc(tiles), {}), dhA = dhRun.assets[0];
  eq([river(dhA, "today").score, river(dhA, "today").value, dhA.ctx.riverMap], [2, 0, "jrc90"], "Dhaka: dry at the asset, wet within about 1 km in the next tile (band 2); the flagged cell is not counted");
  const noteIn = (a, h) => (river(a, h).notes || []).filter((n) => n.startsWith("River flood:"));
  eq([noteIn(dhA, "ssp585_2050"), noteIn(dhA, "today"), (dhA.scores.coastal_flood.ssp585_2050.notes || []).filter((n) => /River flood/.test(n))],
    [["River flood: no 1 km change available here; today's 90 m depths are shown for every future"], [], []], "Dhaka: the no-change note is on the river flood of the futures only, not the coastal score");
  eq(river(dhA, "ssp585_2050").impact.d100, river(dhA, "today").impact.d100, "Dhaka: without a 1 km change the future equals today");
  // a failed read keeps Aqueduct for the asset and says so; a point outside every source tile is told so
  const failing = { ...fakeEnv(), FLOOD_JRC: { async get() { throw new Error("R2 is down"); } } };
  const failedRun = await screenPortfolio([{ name: "Dhaka", latitude: DH[0], longitude: DH[1], type: "Office" }], failing, {}), failedA = failedRun.assets[0];
  eq([failedA.ctx.riverMap, failedA.ctx.riverReason, noteIn(failedA, "today")], ["aqueduct1km", "unavailable", ["River flood: the 1 km Aqueduct map is used here (the 90 m tiles could not be read)"]], "an R2 read that fails keeps Aqueduct for that asset instead of failing the screening");
  const hono = (await screenPortfolio([{ name: "Honolulu", latitude: 21.3069, longitude: -157.8583, type: "Office" }], withJrc(new Map()), {})).assets[0];
  eq([hono.problem, hono.ctx?.riverReason, hono.ctx && noteIn(hono, "today")], [undefined, "outside", ["River flood: the 1 km Aqueduct map is used here (this point is outside the 90 m map)"]], "a point outside every source tile keeps Aqueduct (outside)");

  // 6. Without the binding (as in CI): the sample portfolio is screened on Aqueduct, as before
  ok(res.full.assets.every((a) => a.region.river_map === "Aqueduct 1 km" && a.region.river_map_reason === "no_tiles"), "without the binding every sample asset reads Aqueduct 1 km (no_tiles)");
  console.log("ok   river flood at 90 m: depth curves, return-period shift, reader, rules 4 and 5, screening with and without the binding");
}

// ---------------------------------------------------------------- every hazard on the card's map (c002): POST /api/hazard-window and the drawing rules
{
  const N = 17, PER = N * N, MID = 144, FN = 41, FMID = 20, IDS = CLIMATE_IDS;
  const assets = res.full.assets, hz = (id) => HAZARDS.find((z) => z.id === id);
  const norm = (lon) => ((((lon + 180) % 360) + 360) % 360) - 180;
  const info = [];
  const get = async (lat, lon, hazard) => (await post("/api/hazard-window", { lat, lon, hazard })).json();
  const win = {};                                                                              // win[ref][hazard] = the route's reply
  const t0w = Date.now();
  for (const a of assets) { win[a.ref] = {}; for (const id of IDS) win[a.ref][id] = await get(a.location.latitude, a.location.longitude, id); }
  const msWin = Date.now() - t0w;
  const bandOf = (v, cuts) => 1 + cuts.filter((c) => v >= c).length;                           // hazards.js band(), spelt out

  // 2. Map equals table, centre: 12 assets x 19 horizons x 6 hazards
  let c2 = 0, t2 = 0;
  for (const a of assets) for (const id of IDS) for (const h of HORIZONS) {
    const s = a.scores[id][h.id], v = win[a.ref][id].views[h.id];
    t2++;
    if (v ? Number(v.bands[MID]) === (s ? s.score : 0) : hz(id).type === "chronic" && !h.family && s === null) c2++;
    else console.log(`     centre differs: ${a.ref} ${id} ${h.id}: table ${s?.score}, map ${v?.bands[MID]}`);
  }
  eq([c2, t2], [1368, 1368], "hazard window: the centre digit is the table's score for 12 assets x 19 views x 6 hazards (a chronic hazard at Today has no view and no score)");
  eq(IDS.map((id) => Object.keys(win.P03[id].views).length), [19, 19, 19, 18, 18, 18], "hazard window: 19 views for cyclone, wildfire and heat, the 18 future ones for the chronic three");

  // 3. The printed figures give the band, in every square and view
  const T2 = (x) => Math.floor(x * 100 + 1e-9) / 100;                                          // what the popup prints of a storm rate
  const fromFigures = (id, r, v, k) => {
    const f = (key) => (r.measures.find((m) => m.key === key).where === "fixed" ? r.fixed : v)[key][k];
    if (id === "tropical_cyclone") { const a = T2(f("tc34")), b = T2(f("tc64")), c = T2(f("tc96")); return c >= 0.05 || b >= 0.25 ? 5 : b >= 0.1 || c >= 0.02 ? 4 : b >= 0.03 || a >= 0.2 ? 3 : a >= 0.02 ? 2 : 1; }
    if (id === "wildfire") { const p = f("burnt"), y = f("fire_years"); return (p >= 5 ? 5 : p >= 1.5 ? 4 : p >= 0.5 ? 3 : p >= 0.05 || y >= 8 ? 2 : 1) + (v.raised[k] !== "0" ? 1 : 0); }
    if (id === "extreme_heat") return bandOf(f("days"), BAND_CUTS.extreme_heat);
    if (id === "temperature_rise") return bandOf(f("dT"), BAND_CUTS.temperature_rise);
    if (id === "precipitation_change") { const rx = f("rx5"); return Math.max(bandOf(Math.abs(f("pr")), BAND_CUTS.precipitation_change), rx == null ? 1 : bandOf(rx, BAND_CUTS.precipitation_change)); }
    return bandOf(-f("spei"), BAND_CUTS.drought);
  };
  let c3 = 0, t3 = 0;
  for (const a of assets) for (const id of IDS) {
    const r = win[a.ref][id];
    for (const [hid, v] of Object.entries(r.views)) for (let k = 0; k < PER; k++) {
      const b = Number(v.bands[k]);
      const got = b === 0 ? (r.measures.every((m) => (m.where === "fixed" ? r.fixed : v)[m.key][k] === null) && (!v.raised || v.raised[k] === "0") ? 0 : -1) : fromFigures(id, r, v, k);
      t3++;
      if (got === b) c3++; else if (t3 - c3 < 6) console.log(`     figures differ: ${a.ref} ${id} ${hid} square ${k}: digit ${b}, figures give ${got}`);
    }
  }
  eq([c3, t3], [384948, 384948], "hazard window: in every square of the 12 windows and every view, the band follows from the printed figures by the score's own rule (no score: no figures)");
  eq([toward0(0.29, 2), toward0(61.4, 0), toward0(-0.29, 2), toward0(1.46, 1)], [0.29, 61, -0.29, 1.4], "figures: rounded toward zero (0.29 is 0.29, not 0.28; 61.4 is 61; 1.46 is 1.4)");
  eq(printed(20 - 1e-12, 0, (v) => bandOf(v, [5, 10, 20, 30])), 19, "figures: a value just under a cut, which would round onto the cut, steps one print step toward zero (20 - 1e-12 prints 19)");
  const synth = (more) => ({ tas_hist: 10, ...more });
  const H = (id) => HORIZONS.find((x) => x.id === id);
  const spei = synth({ spei_hist: 0.7, spei_245_2050: 0.4 });                                 // 0.4 - 0.7 = -0.29999999999999993, put back on the 0.01 grid (c137): -0.3, band 3
  eq([climateScores(spei, H("ssp245_2050"), ["drought"]).drought.score, bandMeasures(spei, H("ssp245_2050"), "drought").spei], [3, -0.3], "figures: SPEI 0.40 less 0.70 is a fall of exactly 0.30: band 3, prints -0.30");
  const rcpHeat = synth({ hd35_hist: 2.3, hd35_d_r85_2050: -0.3 });                           // 2.3 - 0.3 = 1.9999999999999998, put back on the 0.1 day grid (c137): 2, band 2
  eq([climateScores(rcpHeat, H("rcp85_2050"), ["extreme_heat"]).extreme_heat.score, bandMeasures(rcpHeat, H("rcp85_2050"), "extreme_heat").days], [2, 2], "figures: RCP heat days 2.3 less 0.3 is exactly 2: band 2, prints 2");
  eq(climateScores(null, H("today")), Object.fromEntries(IDS.map((id) => [id, null])), "climateScores: a sea cell scores nothing");
  eq(IDS.map((id) => climateScores(synth({}), H("today"), [id])[id]), IDS.map(() => null), "climateScores: a land cell with no data scores nothing, and a chronic hazard at Today is null");

  // 4. Off the centre: the score of an asset standing on a corner or edge square is the square's digit
  const SQ = [[0, 0], [0, 8], [0, 16], [8, 0], [8, 16], [16, 0], [16, 8], [16, 16]];
  const cells4 = new Reader(env);
  let c4 = 0, t4 = 0, land4 = 0, sea4 = 0, refused4 = 0;
  for (const a of assets) for (const [i, j] of SQ) {
    const [w, s, e, nth] = floodSquare(win[a.ref].wildfire, i, j), lat = (s + nth) / 2, lon = norm((w + e) / 2);
    const cell = await cells4.point("clim", lat, lon), sea = cell.country == null && cell.popd == null && cell.spei_hist == null;   // c168, spelt out
    const one = (await screenPortfolio([{ name: "square", latitude: lat, longitude: lon }], env, {})).assets[0];
    if (sea) {                                                       // the square is coloured, an asset there is refused: no digit to compare
      sea4++;
      if (one.problem && !one.location && !one.scores) refused4++;
      else console.log(`     sea square not refused: ${a.ref} square (${i}, ${j})`);
      continue;
    }
    if (one.scores) land4++;
    for (const id of IDS) for (const h of HORIZONS) {
      const v = win[a.ref][id].views[h.id], sc4 = one.scores ? one.scores[id][h.id] : null;
      t4++;
      if (v ? Number(v.bands[i * N + j]) === (sc4 ? sc4.score : 0) : sc4 === null) c4++;
      else console.log(`     off-centre differs: ${a.ref} square (${i}, ${j}) ${id} ${h.id}`);
    }
  }
  eq([land4, sea4], [86, 10], "hazard window: of the 96 corner and edge squares, 86 are land and scored and 10 are at sea");
  eq(refused4, 10, "hazard window: an asset on each of the 10 sea squares is refused, with no location and no scores");
  eq([c4, t4], [9804, 9804], "hazard window: an asset at the centre of a corner or edge square scores the digit the reply gives that square (86 of 96 squares scored, 10 refused as at sea; x 6 hazards x 19 views)");
  info.push(`tests 2 to 5: ${c2} of ${t2}; ${c3} of ${t3}; ${c4} of ${t4} (${land4} of 96 corner and edge squares scored, ${refused4} refused as at sea)`);

  // 5. Sea level: the map's bands and rings are the score's
  const flood = {};
  for (const a of assets) { const j = await (await post("/api/flood-window", { lat: a.location.latitude, lon: a.location.longitude })).json(); flood[a.ref] = { ...j, coastal: Buffer.from(j.coastal, "base64") }; }
  let c5 = 0, t5 = 0;
  for (const a of assets) for (const h of HORIZONS) {
    const fw = flood[a.ref], s = a.scores.sea_level_rise[h.id];
    t5++;
    if (!h.family) { if (s === null) c5++; continue; }
    const li = fw.layers.indexOf(fw.views[h.id].layer), at = (i, j) => fw.coastal[li * FN * FN + i * FN + j], wet = (v) => v >= 1 && v <= 254;
    const ring = (rad) => { for (let di = -rad; di <= rad; di++) for (let dj = -rad; dj <= rad; dj++) if (wet(at(FMID + di, FMID + dj))) return true; return false; };
    const centre = at(FMID, FMID);
    const band = wet(centre) ? (centre >= fw.slr_bands_dm[1] ? 5 : 4) : ring(FLOOD_RINGS.near) ? 3 : ring(FLOOD_RINGS.far) ? 2 : 1;
    if (s.score === band) c5++; else console.log(`     sea level differs: ${a.ref} ${h.id}: score ${s.score}, map ${band}`);
  }
  eq([c5, t5], [228, 228], "sea level: the centre byte, the 3 x 3 ring and the 25 x 25 ring give the scored band for 12 assets x 19 views (Today has none)");

  // 6. Geometry and the route
  const mia = await new Reader(env).climWindow(25.7617, -80.1918, 8), g6 = climWindowGeometry(25.7617, -80.1918, 8);
  eq([g6.r0, g6.c0, g6.north, g6.west, g6.n, g6.rows, g6.cols, mia.cells.length], [249, 391, 27.875, -82.375, 17, 721, 1440, PER], "hazard window P03 Miami: first row and column, corner, size and 289 cells");
  const inSquare = (r, lat, lon) => { const [w, s, e, n] = floodSquare(r, 8, 8), x = lon - 360 * Math.round((lon - (w + e) / 2) / 360); return w <= x && x < e && s < lat && lat <= n; };
  const am = await get(-17.004, 179.99, "wildfire"), pole = await get(89.9, 0, "extreme_heat"), none = await get(30, -40, "drought");
  ok(assets.every((a) => inSquare(win[a.ref].wildfire, a.location.latitude, a.location.longitude)) && inSquare(am, -17.004, 179.99),
    "hazard window: square (8, 8) holds the point, for the 12 assets and across the antimeridian (-17.004, 179.99)");
  eq([am.west, am.c0, am.r0, am.north], [-182.125, -8, 420, -14.875], "hazard window at 179.99: the corner is not wrapped, as the worked example says");
  let cellOk = 0;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const [w, s, e, nth] = floodSquare(win.P03.wildfire, i, j), cell = Reader.cell(GRIDS.clim, (s + nth) / 2, (w + e) / 2);
    if (cell.r === win.P03.wildfire.r0 + i && cell.c === (win.P03.wildfire.c0 + j + 1440) % 1440) cellOk++;
  }
  eq(cellOk, PER, "hazard window P03: every square's centre reads back as grid cell (r0 + i, c0 + j)");
  const poleSq = climSquares(pole);
  ok(pole.r0 === -8 && Object.values(pole.views).every((v) => v.bands.length === PER) && poleSq.features.length > 0 && poleSq.features.every((f) => f.properties.i >= 8 && Math.max(...f.geometry.coordinates[0].map((p) => p[1])) <= 90),
    `hazard window at 89.9: rows past the pole are skipped, no square is north of 90 degrees, and each view still has 289 digits (${poleSq.features.length} squares)`);
  ok(Object.values(none.views).every((v) => /^0{289}$/.test(v.bands)) && climSquares(none).features.length === 0, "hazard window with no tile (mid-Atlantic): every digit 0 and no squares, not an error");
  const url = "https://x/api/hazard-window", call = (init) => handleApi("/api/hazard-window", new Request(url, init), env, "https://x");
  const send = (body) => call({ method: "POST", headers: { "Content-Type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });
  eq((await call({ method: "GET" })).status, 405, "hazard window route: GET answers 405");
  eq([await send({ lat: 91, lon: 0, hazard: "wildfire" }), await send({ lat: 0, lon: 0, hazard: "river_flood" }), await send({ lat: 0, lon: 0 }), await send({ lat: 0, hazard: "wildfire" }), await send("not json")].map((x) => x.status),
    [400, 400, 400, 400, 400], "hazard window route: a bad point, a hazard that is not a climate one, or no hazard answers 400");
  eq((await send({ lat: 10, lon: 10, hazard: "wildfire", pad: "x".repeat(2000) })).status, 400, "hazard window route: a body over 1 kB answers 400");
  eq((await call({ method: "OPTIONS" })).status, 204, "hazard window route: the preflight answers 204");
  let puts = 0;
  const spyEnv = fakeEnv(); const put = spyEnv.EXPORTS.put; spyEnv.EXPORTS.put = async (...x) => { puts++; return put(...x); };
  const sizes = [];
  for (const [ref, id] of ["P03", "P11"].flatMap((r) => IDS.map((i) => [r, i]))) {
    const a = A[ref], t1 = Date.now();
    const rsp = await handleApi("/api/hazard-window", new Request(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lat: a.location.latitude, lon: a.location.longitude, hazard: id }) }), spyEnv, "https://x");
    const text = await rsp.text(), j = JSON.parse(text);
    ok(rsp.status === 200 && rsp.headers.get("cache-control") === "no-store" && rsp.headers.get("access-control-allow-origin") === "*" && text.length < 64000, `hazard window ${ref} ${id}: 200, no-store, CORS, ${text.length} characters (under 64 kB)`);
    ok(JSON.stringify(j.legend) === JSON.stringify(hz(id).bands) && Object.values(j.views).every((v) => v.bands.length === PER && j.measures.every((m) => m.where === "fixed" || v[m.key].length === PER))
      && Object.values(j.fixed).every((f) => f.length === PER), `hazard window ${ref} ${id}: the legend is the hazard's bands and every view has 289 digits and 289 figures`);
    sizes.push(`${ref} ${id.replace(/_.*/, "")} ${text.length}`); if (ref === "P03" && id === "wildfire") info.push(`one /api/hazard-window call (P03 wildfire, 19 views x 289 squares) took ${Date.now() - t1} ms in Node with the fake env`);
  }
  eq(puts, 0, "hazard window route: nothing is written to the EXPORTS store");
  info.push(`reply sizes in characters (P03 then P11): ${sizes.join(", ")}`);
  const fw = await (await post("/api/flood-window", { lat: 51.952, lon: 4.045 })).json();
  eq([fw.slr_bands_dm, fw.rings, fw.ring, fw.bands_dm, fw.n, fw.rp], [[1, Math.round(SEA_LEVEL_DEPTH_BAND_M * 10)], { near: 1, far: 12 }, 1, [1, 5, 15], 41, 100], "flood window route: keeps its old fields and adds slr_bands_dm [1, 10] and rings { near: 1, far: 12 }");
  eq([SEA_LEVEL_DEPTH_BAND_M, FLOOD_RINGS], [1.0, { near: 1, far: 12 }], "the two constants keep the engine's values");

  // 7. Colour and popup rules, replayed on the card's own output
  const C5 = ["#1A9850", "#91CF60", "#FEE08B", "#FC8D59", "#D73027"], CLEAR = "rgba(0,0,0,0)";
  const matchOf = (expr, v) => { for (let i = 2; i + 1 < expr.length; i += 2) if (expr[i] === v) return expr[i + 1]; return expr[expr.length - 1]; };   // strict equality, as MapLibre's match
  const sqs = climSquares(win.P03.extreme_heat);
  let c7 = 0, t7 = 0;
  for (const [hid, v] of Object.entries(win.P03.extreme_heat.views)) {
    const fill = bandFill(hid, C5);
    for (const f of sqs.features) { const b = Number(v.bands[f.properties.k]); t7++; if (matchOf(fill, f.properties[hid]) === (b === 0 ? CLEAR : C5[b - 1])) c7++; }
  }
  eq([c7, t7], [t7, t7], `bandFill: on climSquares' own output (${sqs.features.length} P03 heat squares x 19 views) every square gets the colour of its digit, 0 clear`);
  ok(sqs.features.every((f) => Object.values(f.properties).every((x) => typeof x === "number")) && sqs.features.length > 0 && sqs.features.length <= PER, "climSquares: every property is a number (a match on a string would leave every square clear)");
  eq([matchOf(bandFill("v", C5), 0), matchOf(bandFill("v", C5), "3"), matchOf(bandFill("v", C5), undefined), matchOf(bandFill("v", C5), 5)], [CLEAR, CLEAR, CLEAR, C5[4]], "bandFill: 0, a string and a missing property are clear");
  const sl = seaLevelFill("k", [C5[3], C5[4]], [1, 10]);
  const stepOf = (expr, v) => { let out = expr[2]; for (let i = 3; i < expr.length; i += 2) if (expr[i] < v) out = expr[i + 1]; return out; };
  let c7s = 0;
  for (let v = 0; v <= 255; v++) if (stepOf(sl, v) === (v === 0 || v === 255 ? CLEAR : v / 10 >= SEA_LEVEL_DEPTH_BAND_M ? C5[4] : C5[3])) c7s++;
  eq([c7s, sl.filter((x, i) => i >= 3 && i % 2 === 1)], [256, [0.5, 9.5, 254.5]], "seaLevelFill: all 256 bytes get the colour of the sea level score band (0 and 255 clear), stops at 0.5, 9.5 and 254.5");
  const labels = { bands: [null, "Very low", "Low", "Medium", "High", "Very high"], view: "2050, SSP5-8.5" };
  const wfLegend = hz("wildfire").bands, wfReply = { measures: BAND_MEASURES.wildfire, legend: wfLegend, fixed: { burnt: [1.2], fire_years: [14] }, views: { ssp585_2050: { bands: "4", raised: "1" } } };
  eq(cellTip(wfReply, 0, "ssp585_2050", labels), "High: 1.5% to 5% a year. 1.2% of the land within about 25 km burnt in an average year; fires in 14 of 20 years. Raised one band from Medium (0.5% to 1.5% a year) because fire weather days rise by half or more. 2050, SSP5-8.5.",
    "cellTip: the wildfire worked example");
  eq(cellTip({ ...wfReply, views: { v: { bands: "4", raised: "2" } } }, 0, "v", labels).includes("because it gets at least 1.0 C warmer and drier (SPEI-12 down 0.3 or more). 2050"), true, "cellTip: a band raised by the warmer-and-drier rule says so");
  // The warmer-and-drier raise (c072): no square of the 12 windows takes it, so one synthetic cell does. This mirrors
  // hazardWindow's steps (src/api.js: climateScores, bandMeasures, wildfireRaised on one cell and view); it does not call the route
  const { wildfireRaised } = await import("../src/hazards.js");
  const wdCell = (more) => synth({ fire_bf: 0.006, fire_yrs: 14, tas_d_245_2050: 1.2, spei_hist: 0, spei_245_2050: -0.4, ...more });
  const wdView = (cell) => { const h = H("ssp245_2050"), s = climateScores(cell, h, ["wildfire"]).wildfire, m = bandMeasures(cell, h, "wildfire");
    return { s, reply: { measures: BAND_MEASURES.wildfire, legend: wfLegend, fixed: { burnt: [m.burnt], fire_years: [m.fire_years] },
      views: { ssp245_2050: { bands: String(s.score), raised: String(wildfireRaised(cell, h)) } } } }; };
  const wd = wdView(wdCell({})), wdV = wd.reply.views.ssp245_2050;
  eq([wd.s.score, wdV.raised, wd.reply.fixed.burnt[0], fromFigures("wildfire", wd.reply, wdV, 0), wd.s.note],
    [4, "2", 0.6, 4, "Raised one band: +1.2 C warmer and drier (SPEI-12 -0.40)"],
    "wildfire warmer and drier: burnt 0.6% (band 3), 1.2 C warmer, SPEI-12 -0.40 and no fire weather is band 4, raised 2, and the printed figures give 4");
  eq(cellTip(wd.reply, 0, "ssp245_2050", { ...labels, view: "2050, SSP2-4.5" }),
    "High: 1.5% to 5% a year. 0.6% of the land within about 25 km burnt in an average year; fires in 14 of 20 years. Raised one band from Medium (0.5% to 1.5% a year) because it gets at least 1.0 C warmer and drier (SPEI-12 down 0.3 or more). 2050, SSP2-4.5.",
    "cellTip: the warmer-and-drier worked example");
  const wf12 = wdView(wdCell({ fwi_245_2050: 1.2 }));
  eq([wf12.s.score, wf12.reply.views.ssp245_2050.raised], [3, "0"], "wildfire: where there is fire weather data it decides (x1.2, no raise), not the warmer-and-drier rule");
  eq(cellTip({ ...wfReply, views: { v: { bands: "0", raised: "0" } } }, 0, "v", labels), null, "cellTip: band 0 has no popup");
  const heatReply = (days) => ({ measures: BAND_MEASURES.extreme_heat, legend: hz("extreme_heat").bands, fixed: {}, views: { v: { bands: "5", days: [days] } } });
  eq([cellTip(heatReply(61), 0, "v", labels), cellTip(heatReply(1), 0, "v", labels).includes("1 day a year"), cellTip(heatReply(null), 0, "v", labels).includes("No data a year above 35 C")],
    ["Very high: 60 days or more. 61 days a year above 35 C or with a heat index of 39 C or more, whichever is higher. 2050, SSP5-8.5.", true, true], "cellTip: heat prints the figure that set the band, the singular 'day', and 'no data'");
  const tcReply = (a, b, c) => ({ measures: BAND_MEASURES.tropical_cyclone, legend: hz("tropical_cyclone").bands, fixed: { tc34: [a], tc64: [b], tc96: [c] }, views: { v: { bands: "4" } } });
  ok(cellTip(tcReply(0.425, 0.04, 0.02), 0, "v", labels).includes("tropical storms (34 kt+) 0.42, hurricane-force (64 kt+) 0.04, major (96 kt+) 0.02") && cellTip(tcReply(0.004, 0, 0), 0, "v", labels).includes("tropical storms (34 kt+) under 0.01, hurricane-force (64 kt+) 0.00"),
    "cellTip: storm rates print to two decimals, and a rate above zero but below 0.01 says 'under 0.01'");
  ok(cellTip({ measures: BAND_MEASURES.drought, legend: hz("drought").bands, fixed: {}, views: { v: { bands: "2", spei: [-0.29] } } }, 0, "v", labels).includes("SPEI-12 drought index -0.29 (negative means drier)")
    && cellTip({ measures: BAND_MEASURES.precipitation_change, legend: hz("precipitation_change").bands, fixed: {}, views: { v: { bands: "4", pr: [2], rx5: [23] } } }, 0, "v", labels).includes("Annual rainfall +2%, wettest 5 days +23%; the larger counts"),
    "cellTip: signed figures (drought -0.29, rainfall +2% and +23%)");

  // 7b. The compare swipe (c045): where the cut falls, where the line is drawn, the fill, and the default view B
  const { swipeColumn, swipeEdge, swipeFill, compareDefault } = await import("../src/charts.js");
  const { SCENARIOS } = await import("../src/config.js");
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  const miami = { west: -82.375, res: 0.25, n: 17 }, anti = { west: -182.125, res: 0.25, n: 17 };
  const houston = { west: -180 + 10147 / 120, res: 1 / 120, n: 41 };
  const gMia = climWindowGeometry(25.7617, -80.1918, 8), gAm = climWindowGeometry(-17.004, 179.99, 8), gHou = floodWindowGeometry(29.7355, -95.27, 20);
  ok(near(gMia.west, miami.west) && near(gAm.west, anti.west) && near(gHou.west, houston.west) && [gMia.res, gHou.res, gMia.n, gHou.n].join() === "0.25,0.008333333333333333,17,41",
    `swipe: the worked examples' windows are the engine's own (Miami ${gMia.west}, antimeridian ${gAm.west}, Houston ${gHou.west})`);
  eq([-80.0, -80.1, -90.0, -70.0, -78.125].map((l) => swipeColumn(miami, l)), [10, 9, 0, 17, 17], "swipeColumn: Miami at -80.0, -80.1, -90.0, -70.0 and the east edge");
  eq([179.9, -179.9, 180.1, -539.9].map((l) => swipeColumn(anti, l)), [8, 9, 9, 9], "swipeColumn: across the antimeridian, any world copy of the divider gives the same column");
  eq([-95.27, -95.30, -95.2].map((l) => swipeColumn(houston, l)), [21, 17, 29], "swipeColumn: Houston flood window (the asset's square, column 20, is on the left of a divider at the asset)");
  ok(near(swipeEdge(miami, 10, -80.0), -79.875) && near(swipeEdge(anti, 8, 179.9), 179.875), "swipeEdge: -79.875 at Miami for jx 10, 179.875 across the antimeridian for jx 8 (in the pointer's own world copy)");
  ok(near(swipeEdge(miami, swipeColumn(miami, -82.3), -82.3), -82.375) && near(swipeEdge(miami, swipeColumn(miami, -78.2), -78.2), -78.125) && swipeEdge(miami, swipeColumn(miami, -82.5), -82.5) === null && swipeEdge(miami, swipeColumn(miami, -78.0), -78.0) === null,
    "swipeEdge: within half a square of either end the line is drawn on the window's own edge, not inside a square; outside the window it is null (drawn at the divider)");
  {
    let inside = 0, tried = 0;                                                                   // the line is on a column edge, never inside a square, wherever the divider is over the window
    for (let l = -82.375; l <= -78.125 + 1e-9; l += 0.0137) { tried++; const jx = swipeColumn(miami, l), e = swipeEdge(miami, jx, l); if (e !== null && near((e - miami.west) / miami.res, jx) && Math.abs(e - l) <= 0.125 + 1e-9) inside++; }
    eq(inside, tried, `swipeEdge: over ${tried} divider positions across the Miami window the line sits on edge jx, within half a square of the divider`);
  }
  const fa = ["match", ["get", "a"], 1, "A", "clear"], fb = ["match", ["get", "b"], 1, "B", "clear"];
  ok(swipeFill(fa, fb, 17, 17) === fa && swipeFill(fa, fb, 0, 17) === fb && swipeFill(fa, fb, 18, 17) === fa, "swipeFill: jx at or past n gives fillA itself, jx 0 gives fillB itself");
  eq(swipeFill(fa, fb, 9, 17), ["case", ["<", ["get", "j"], 9], fa, fb], "swipeFill: between, one case on the square's column j");
  {
    const evalFill = (e, p) => e[0] === "case" ? evalFill(p[e[1][1][1]] < e[1][2] ? e[2] : e[3], p) : matchOf(e, p[e[1][1]]);        // MapLibre's case, < and match, for these expressions
    const heat = win.P03.extreme_heat, hs = climSquares(heat), ea = bandFill("today", C5), eb = bandFill("ssp585_2100", C5), s9 = swipeFill(ea, eb, 9, heat.n);
    let bad = 0, dl = 0, dr = 0, nl = 0, nr = 0;
    for (const f of hs.features) {
      const p = f.properties, a = matchOf(ea, p.today), b = matchOf(eb, p.ssp585_2100), left = p.j < 9;
      if (evalFill(s9, p) !== (left ? a : b)) bad++;
      if (left) nl++; else nr++;
      if (a !== b) { if (left) dl++; else dr++; }
    }
    ok(bad === 0 && dl > 0 && dr > 0, `swipeFill: on the ${hs.features.length} P03 heat squares (Today against 2100 SSP5-8.5) every square left of column 9 takes A's colour and the rest B's; the views differ on both sides (${dl} of ${nl} left, ${dr} of ${nr} right), so a swap would fail`);
  }
  const cd = (fam, a, chronic) => compareDefault(fam, Object.keys(SCENARIOS[fam]), a, chronic);
  eq([cd("ssp", "ssp245_2050", false), cd("ssp", "ssp585_2100", false), cd("ssp", "ssp585_2100", true), cd("rcp", "rcp85_2100", false), cd("ssp", "today", true), cd("rcp", "today", false)],
    [{ year: "2100", scen: "585" }, { year: "today", scen: "585" }, { year: "2050", scen: "585" }, { year: "today", scen: "85" }, { year: "2100", scen: "585" }, { year: "2100", scen: "85" }],
    "compareDefault: the card's opening view, 2100 SSP5-8.5 on the left (Today, or 2050 for a chronic hazard), RCP8.5, and Today on the left");
  ok(Object.keys(SCENARIOS.ssp).join() === "126,245,585" && Object.keys(SCENARIOS.rcp).join() === "26,45,85" && SCENARIOS.ssp[585].pair === "85" && SCENARIOS.rcp[26].pair === "126",
    "compareDefault: the scenario keys list in ascending order, the family's last is the highest, and each scenario has its pair");
  {
    // The card's own functions run against a stand-in map that is linear in longitude (as Web Mercator is): the Miami heat window fills a
    // 600 px map, so 1 degree is 600 / 4.25 px. Nothing here needs a browser; the browser check does the rest.
    const html = readFileSync(new URL("../src/app.html", import.meta.url), "utf8");
    const fnSrc = (name) => (html.match(new RegExp(`^  function ${name}\\(.*\\}\\s*(//.*)?$`, "m")) || html.match(new RegExp(`^  function ${name}\\([^]*?^  \\}$`, "m")) || [""])[0];
    const names = ["layKind", "layFam", "curReply", "climColours", "floodColours", "seaColours", "viewLayer", "viewB", "viewYear", "chronicLayer", "lastScen", "floodMapLabel", "floodDry", "emptyLine", "viewNotes", "fillFor", "sameFill", "barNotes", "statusLine", "cmpFix", "cmpFamily", "sideView", "cmpLng", "paintLayer", "cmpSetP", "cmpKey"];
    ok(names.every((n) => fnSrc(n)), `swipe: the card has ${names.filter((n) => !fnSrc(n)).join(", ") || "every function the test runs"}`);
    const W = 600, ppd = W / (miami.n * miami.res), lng0 = miami.west;
    const lay = { id: "extreme_heat", cur: "k", replies: { k: win.P03.extreme_heat }, painted: "" }, painted = [], placed = [];
    const S = { horizon: "today", fam: "ssp", cmp: { on: true, year: "2100", scen: "585", p: 52 } };     // 52 for most checks (8.84 columns, off the tie); 50 puts the divider on 8.5 columns, a tie that floating point can settle either way, and has its own check below
    const map = { getLayer: () => true, getCenter: () => ({ lat: 25.76 }), unproject: ([x]) => ({ lng: lng0 + x / ppd }), project: ([lng]) => ({ x: (lng - lng0) * ppd }), setPaintProperty: (id, prop, expr) => painted.push(expr) };
    const make = new Function("S", "lay", "map", "mapEl", "CFG", "BANDS", "hz", "bandFill", "seaLevelFill", "floodFill", "swipeColumn", "swipeEdge", "swipeFill", "cmpPlace", "CLEARC", "mapFailed",
      "var cmpJx = null;\n" + names.map(fnSrc).join("\n") + "\nreturn { paintLayer: paintLayer, cmpFix: cmpFix, cmpKey: cmpKey, cmpSetP: cmpSetP, statusLine: statusLine, fillFor: fillFor, sideView: sideView, cmpFamily: cmpFamily, barNotes: barNotes };");
    const CFGs = { scenarios: SCENARIOS }, BANDSs = [null, ...C5.map((colour) => ({ colour }))];
    const card = make(S, lay, map, { clientWidth: W, clientHeight: 300 }, CFGs, BANDSs, (id) => HAZARDS.find((h) => h.id === id), bandFill, seaLevelFill, floodFill, swipeColumn, swipeEdge, swipeFill, (x) => placed.push(x), "rgba(0,0,0,0)", false);
    const heat = win.P03.extreme_heat;
    card.paintLayer(heat);
    const e9 = painted[painted.length - 1];
    ok(e9[0] === "case" && e9[1][2] === 9 && Math.abs(placed[placed.length - 1] - (miami.west + 9 * miami.res - lng0) * ppd) < 1e-6,
      `swipe: the divider at 52% of the Miami window (8.84 columns) cuts at column 9 and the line is drawn on that edge (${placed[placed.length - 1]} px), not at the divider (312 px)`);
    const jxs = [], n0 = painted.length;
    for (let p = 0; p <= 100; p += 0.5) { card.cmpSetP(p); jxs.push(lay.painted.split("|").pop()); }
    ok(painted.length - n0 === miami.n + 1 && new Set(jxs).size === miami.n + 1 && jxs.every((v, i) => i === 0 || Number(v) >= Number(jxs[i - 1])),
      `swipe: a sweep over the whole window moves the cut through all ${miami.n + 1} columns, in order, and repaints ${painted.length - n0} times (n + 1 for one sweep)`);
    card.cmpSetP(0); ok(painted[painted.length - 1][0] === "match" && placed[placed.length - 1] === 0, "swipe: the divider at the window's west edge is all view B, and the line is on the edge");
    card.cmpSetP(100); ok(painted[painted.length - 1][0] === "match" && (placed[placed.length - 1] === null || Math.abs(placed[placed.length - 1] - W) < 1e-6), "swipe: at the east edge it is all view A, and the line is on the edge (or at the divider, which is the edge)");
    card.cmpSetP(52);
    const prevent = { n: 0 }, key = (k) => card.cmpKey({ key: k, preventDefault: () => prevent.n++ }), jxNow = () => Number(lay.painted.split("|").pop());
    const j0 = jxNow(); key("ArrowRight"); const j1 = jxNow(); key("ArrowLeft"); key("ArrowLeft"); const j2 = jxNow();
    ok(j1 === j0 + 1 && j2 === j0 - 1 && prevent.n === 3, `swipe: each arrow key moves the colour edge by one column (${j0}, ${j1}, ${j2}) and stops the map panning`);
    key("Home"); const jh = jxNow(); key("End"); const je = jxNow(); key("PageDown"); const jp = jxNow(); key("Tab");
    ok(jh === 0 && je === miami.n && jp < je && prevent.n === 6, `swipe: Home and End go to the ends (${jh}, ${je}), Page Down moves five steps (${jp}), other keys are left alone`);
    // the default divider, p = 50, is the tie (8.5 columns): an arrow press must still move the colour edge by exactly one column, either way
    card.cmpSetP(50);
    const t0 = jxNow(); key("ArrowRight"); const t1 = jxNow(); key("ArrowRight"); const t2 = jxNow(); key("ArrowLeft"); key("ArrowLeft"); const t3 = jxNow();
    ok(t1 === t0 + 1 && t2 === t0 + 2 && t3 === t0, `swipe: from the default divider (p = 50, a tie) each arrow press moves the colour edge by exactly one column (${t0}, ${t1}, ${t2}, ${t3})`);
    card.cmpSetP(50); key("PageUp"); const tp = jxNow(); card.cmpSetP(50); key("PageDown"); const tq = jxNow();
    ok(tp === t0 + 5 && tq === t0 - 5, `swipe: Page Up and Page Down from the tie move five columns (${t0}, ${tp}, ${tq})`);
    key("End"); key("ArrowLeft");
    ok(jxNow() === miami.n - 1, "swipe: from the east edge an arrow press moves the colour edge by one column");
    // a popup reads the side its square is on: columns left of the cut read view A, the rest view B; with Compare off, always view A
    card.cmpSetP(52);
    const jc = jxNow();
    ok(card.sideView(jc - 1) === "today" && card.sideView(0) === "today" && card.sideView(jc) === "ssp585_2100" && card.sideView(miami.n - 1) === "ssp585_2100",
      `swipe: a square left of column ${jc} reads view A (today) and the others view B (2100 SSP5-8.5)`);
    S.cmp.on = false; ok(card.sideView(miami.n - 1) === "today", "swipe: with Compare off every square reads view A"); S.cmp.on = true;
    // the family switch keeps view B's emissions level: SSP5-8.5 to RCP8.5 and back, SSP2-4.5 to RCP4.5, and the same family changes nothing
    S.cmp.scen = "585"; card.cmpFamily("rcp"); const toRcp = S.cmp.scen; S.fam = "rcp"; card.cmpFamily("ssp"); const toSsp = S.cmp.scen; S.fam = "ssp";
    S.cmp.scen = "245"; card.cmpFamily("rcp"); const to45 = S.cmp.scen; S.cmp.scen = "245"; card.cmpFamily("ssp");
    eq([toRcp, toSsp, to45, S.cmp.scen], ["85", "585", "45", "245"], "swipe: the family switch moves view B's scenario to its pair (585 to 85 and back, 245 to 45), and the same family leaves it");
    S.cmp.scen = "585";
    S.cmp.year = "today"; lay.id = "temperature_rise"; card.cmpFix();
    ok(S.cmp.on && S.cmp.year === "2050" && S.cmp.scen === "585", "swipe: a chronic hazard has no Today view, so a right side at Today becomes 2050 under the family's last scenario");
    lay.id = "tropical_cyclone"; card.cmpFix(); ok(!S.cmp.on, "swipe: Cyclone switches Compare off");
    S.cmp.on = true; lay.id = "off"; card.cmpFix(); ok(!S.cmp.on, "swipe: Overall switches Compare off");
    // two flood views that read the same map say so (SSP1-2.6 and SSP2-4.5 in 2050 both read RCP4.5 2050)
    const fl = { n: 2, layers: ["hist", "45_2050", "85_2050"], river: new Uint8Array([0, 0, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0]), views: { ssp126_2050: { layer: "45_2050" }, ssp245_2050: { layer: "45_2050" }, ssp585_2050: { layer: "85_2050" } } };
    lay.id = "river_flood"; S.cmp.on = true; S.cmp.year = "2050"; S.cmp.scen = "245"; S.horizon = "ssp126_2050";
    ok(card.statusLine(fl) === "Both sides use the same flood map (RCP4.5 map).", `swipe: ${card.statusLine(fl)}`);
    S.cmp.scen = "585";
    ok(card.statusLine(fl) === "" && card.fillFor(fl, "ssp126_2050").key === "45_2050", "swipe: two views that read different flood maps say nothing");
    // sea level reads the same coastal map on both sides: it says "map", not "the same view" (two views on one map)
    const se = { ...fl, coastal: fl.river, slr_bands_dm: [1, 10] };
    lay.id = "sea_level_rise"; S.cmp.scen = "245";
    ok(card.statusLine(se) === "Both sides use the same sea level map (RCP4.5 map).", `swipe: sea level, ${card.statusLine(se)}`);
    S.cmp.scen = "585";
    ok(card.statusLine(se) === "", "swipe: sea level on two different maps says nothing");
    // a dry window: when both sides read the same map the empty-window line is said once, not again as "Right side: ..."
    const dry = { n: 2, layers: ["hist", "45_2050"], river: new Uint8Array(8), views: { ssp126_2050: { layer: "45_2050" }, ssp245_2050: { layer: "45_2050" } } };
    lay.id = "river_flood"; S.cmp.scen = "245";
    eq(card.statusLine(dry), "No 1-in-100-year river flooding is mapped in this window (about 38 km north to south). Both sides use the same flood map (RCP4.5 map).", "swipe: both sides on one dry map say so once");
    // the notes under the bar: B's follow "Right side: "; on the same map a note that A already says is not said again, but B's own stay
    const wn = (layer, notes) => ({ layer, notes });
    const fln = { ...fl, views: { ssp126_2050: wn("45_2050", ["N1"]), ssp245_2050: wn("45_2050", ["N1", "N2"]), ssp585_2050: wn("85_2050", ["N1"]) } };
    const notesFor = (scen) => { S.cmp.scen = scen; return card.barNotes(fln); };
    eq([notesFor("245"), notesFor("126"), notesFor("585")], [["N1", "Right side: N2"], ["N1"], ["N1", "Right side: N1"]],
      "swipe: same map, B's own note follows \"Right side:\" and A's note is not repeated; a different map says all of B's notes");
    S.cmp.on = false; eq(card.barNotes(fln), ["N1"], "swipe: with Compare off the notes are view A's alone");
    S.cmp.on = true; lay.id = "extreme_heat"; S.horizon = "today"; S.cmp.year = "2100"; S.cmp.scen = "585";
    const heatN = { ...win.P03.extreme_heat, notes: { today: ["T"], ssp585_2100: ["T", "S"] } };
    eq(card.barNotes(heatN), ["T", "Right side: T; S"], "swipe: climate notes, two different views: view A's, then all of view B's after \"Right side:\"");
  }
  const cardSwipe = appHtml("https://x");
  ok(["data-cmp", "data-cmp-year", "data-cmp-scen", 'role="slider"', 'aria-label="Compare divider"', "swipeFill", "compareDefault", "fill-color-transition"].every((s) => cardSwipe.includes(s)) && /"fill-color-transition": \{ duration: 0 \}/.test(cardSwipe),
    "the card carries the compare ids, the slider role and the cells layer's fill-color-transition of 0 ms");
  ok(cardSwipe.includes('aria-describedby="mb-cmpwhy"') && cardSwipe.includes('role="group" aria-label="Right side of the compare divider"'),
    "the Compare button points at its reason (aria-describedby) and the Right side row is a named group");

  // 8. Unchanged
  eq([CARD_URI, tools.length, tools[0].name], ["ui://widget/climate-risk-v2b.html", 1, "screen_climate_risk"], "tool list and CARD_URI are unchanged");

  // Information for the build notes
  const reader = new Reader(env);
  const heatSetBy = { hi: 0, hd: 0, tot: 0 }, rainSetBy = { rx: 0, pr: 0, tot: 0 };
  for (const a of assets) {
    const w = await reader.climWindow(a.location.latitude, a.location.longitude, 8);
    for (const cell of w.cells) for (const h of HORIZONS) {
      if (!cell || cell.tas_hist == null) continue;
      const cl = climateOf(cell, h);
      if (cl.hd35 != null || cl.hi39 != null) { heatSetBy.tot++; const d = bandOf(cl.hd35 ?? 0, BAND_CUTS.extreme_heat), i = bandOf(cl.hi39 ?? 0, BAND_CUTS.extreme_heat); if (i > d) heatSetBy.hi++; else if (d > i) heatSetBy.hd++; }
      if (h.family && cl.pr_pct != null) { rainSetBy.tot++; const p = bandOf(Math.abs(cl.pr_pct), BAND_CUTS.precipitation_change), x = cl.rx5_pct == null ? 1 : bandOf(cl.rx5_pct, BAND_CUTS.precipitation_change); if (x > p) rainSetBy.rx++; else if (p > x) rainSetBy.pr++; }
    }
  }
  info.push(`across the 12 windows: heat square-views ${heatSetBy.tot}, heat index (hi39) sets the band in ${heatSetBy.hi}, days above 35 C in ${heatSetBy.hd}; rainfall square-views ${rainSetBy.tot}, Rx5day sets the band in ${rainSetBy.rx}, annual change in ${rainSetBy.pr}`);
  for (const ref of ["P03", "P07", "P12"]) {
    const c = await reader.point("clim", A[ref].location.latitude, A[ref].location.longitude), cl = climateOf(c, H("ssp585_2050"));
    const d = bandOf(cl.hd35 ?? 0, BAND_CUTS.extreme_heat), i = bandOf(cl.hi39 ?? 0, BAND_CUTS.extreme_heat);
    info.push(`${ref} 2050 SSP5-8.5 centre: hd35 ${cl.hd35}, hi39 ${cl.hi39}, band ${Math.max(d, i)}, set by ${d === i ? "both" : i > d ? "hi39" : "hd35"}` + (ref === "P03" ? `; tc34 ${c.tc34}, tc64 ${c.tc64}, tc96 ${c.tc96}, cyclone centre band ${win.P03.tropical_cyclone.views.today.bands[MID]}` : ""));
  }
  const rows250 = Array.from({ length: 250 }, (_, i) => ({ ...rows[i % rows.length], ref: `R${i}` }));
  const big = buildResult(await screenPortfolio(rows250, env, {}), "2026-12-09");
  info.push(`JSON.stringify(full).length: ${JSON.stringify(res.full).length} for the 12 sample assets, ${JSON.stringify(big.full).length} for 250 rows`);
  const climHave = tilesFor(testPoints()).filter((t) => t.startsWith("clim/")), climOld = new Set(testPoints().map(([lat, lon]) => `clim/${Math.floor(Math.round((90 - lat) / 0.25) / 40)}-${Math.floor(((Math.round((lon + 180) / 0.25) % 1440) + 1440) % 1440 / 40)}`));
  const climNeed = new Set();
  for (const [lat, lon] of testPoints()) {
    const { r0, c0, n } = climWindowGeometry(lat, lon, 8);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (r0 + i >= 0 && r0 + i < 721) climNeed.add(`clim/${Math.floor((r0 + i) / 40)}-${Math.floor((((c0 + j) % 1440) + 1440) % 1440 / 40)}`);
  }
  eq([...climNeed].filter((t) => !climHave.includes(t)), [], "tile set: every climate tile a 17 x 17 window touches is in the test tile set");
  info.push(`tile-set.mjs: ${climHave.length} climate tiles for ${testPoints().length} points (${climOld.size} before): added ${climHave.filter((t) => !climOld.has(t)).join(" ")}`);
  console.log(`ok   every hazard on the map: ${win.P03.wildfire.n} x ${win.P03.wildfire.n} squares, route, figures, colours and popups (12 assets x 6 hazards in ${msWin} ms)`);
  for (const line of info) console.log("     " + line);
}

// ---------------------------------------------------------------- c003: static maps (tests 1 and 9: the moved code and the card are unchanged)
// Recorded on the base commit, main at 1e8e5f5 (15 Dec 2026), before window.js and ascii.js existed: by running that commit's own
// routes on the sample portfolio's P02, P03 and P11. Every number is rounded to 12 significant figures before hashing, as c002's
// scores-main fixture was until c098 deleted it (Node 22 and Node 26 differ in the last binary digit of `**`).
// The three tropical_cyclone entries were recorded again on 17 Dec 2026 (c038): the reply's `source` text changed, nothing else.
// Five entries were recorded again on 19 Dec 2026 (c137, on main d5e9302218): drought and precipitation_change of P02 and P03, and
// drought of P11. Each differs from the base commit's reply only at 83 square-views (28, 6, 24, 1 and 24), where the band digit is one
// higher and the popup figure that follows moves: a figure made from two stored values is exactly on a cut there.
// The three flood entries were recorded again on 23 Dec 2026 (c018, on main 5d6c17e): the six SSP2-4.5 and SSP5-8.5 views gained the
// note "SSP: flood maps from the matching RCP" in views[...].notes, nothing else (with that note removed the old hashes come back).
// The wildfire entries were replaced by a rule test in test/unit/c144-wildfire-words.test.mjs (c144).
const BASE_SHA = {
  P02: { flood: "3917ffcaf7ca00a2cafdae20015bba2032be4b2b6ef84f1a8ed006e87cdca0d1", tropical_cyclone: "e3be6c27b944ad603310b045e2704505d4bf6912c6d79434d8d0a096c7aad17d", extreme_heat: "05522a731eb9cc0cab841e70e6bb8e4506d2cfb7a46485737597b1a10cbd95b8", temperature_rise: "156031834b4787dbefca44a43f306b2491e33f460584ed3c35f2c0c32defc820", precipitation_change: "0761c76047c125206ff8178f1541bd14f5ed0956ffba7e245ad1ef1efbfa11e7", drought: "bcb34b60bd934c794519a7dc441305bc9e6db98e5e610ee3d57d61ccafc5b2fe" },
  P03: { flood: "73ded730108a971b007ad2e7549ffab43b741f2847ddbc4b39c5e5a2d172712a", tropical_cyclone: "8d00288e33012582c49f062948b80559742c5a890e90c1aafe843b57041ea752", extreme_heat: "846922047d3764b39b59cb19ee1564e45f6aef40d1c79dcddf7616a8fee45727", temperature_rise: "d266c2a7c893be7a371768eeff70e1bf47cbfee112ce0e7ba32ba354562cfeea", precipitation_change: "5e0ba9e24cfb0bb58058d189570f2959b0ac075520efaf4dbfebef3d3ad85f8a", drought: "be7c8d54344ab8e0c9d04d20e57b29b817c9df830d6c2b22d1982168b7cc1f6b" },
  P11: { flood: "ee3cc132a56fc17cce132053bcc5b16c8bd47c601de3f9d6da8618ff2569b2b8", tropical_cyclone: "366e6a071f43b3bf676dad7b1480063b47f69c8a6dc3e40e1e4ae9fc61a75b52", extreme_heat: "133e231b3c53a468be65fa880b5a8efedc975361545cd24d0e3e91d4eca29450", temperature_rise: "a924f878e768ac6a4f49c50a20f4cf418e3878d8993f90cf63380b2d702f4db8", precipitation_change: "49b42d3b5ba83704b6c1909ed355960fc9a9b7101d2d46b8ae1b90ad4ba921f3", drought: "defd3946c35434fd0bbd5e432962e5aa93833e4c06f757fa583ac4470179bc25" },
};
// report.js's SWAP, as code points, in order (13 entries): it moved to ascii.js unchanged.
const BASE_SWAP = [["2265", ">="], ["2264", "<="], ["2212", "-"], ["2192", "->"], ["2013", "-"], ["2014", "-"], ["2019", "'"], ["2018", "'"], ["201c", '"'], ["201d", '"'], ["a0", " "], ["2009", " "], ["202f", " "]];
const shaRound = (x) => createHash("sha256").update(JSON.stringify(x, (k, v) => (typeof v === "number" ? +v.toPrecision(12) : v))).digest("hex");
{
  // 1. The moved code: the 18 replies are the base commit's
  let same = 0;
  for (const ref of ["P02", "P03", "P11"]) {
    const { latitude: lat, longitude: lon } = A[ref].location;
    // c283: the middle coastal square is the depth the score read. The hashes were taken with the asset's own square there, so
    // its raw bytes go back before hashing (they stay right whatever the reading is)
    const flood = await (await post("/api/flood-window", { lat, lon })).json();
    const raw = await new Reader(env).floodWindow(lat, lon, 20), coastal = Buffer.from(flood.coastal, "base64");
    for (let li = 0; li < raw.layers.length; li++) { const own = li * 41 * 41 + 20 * 41 + 20; coastal[own] = raw.coastal[own]; }
    flood.coastal = coastal.toString("base64");
    const got = { flood: shaRound(flood) };
    for (const id of CLIMATE_IDS) got[id] = shaRound(await (await post("/api/hazard-window", { lat, lon, hazard: id })).json());
    for (const [k, v] of Object.entries(BASE_SHA[ref])) { if (got[k] === v) same++; else console.log(`     reply differs from the base commit: ${ref} ${k}`); }
  }
  eq(same, 18, "moved code: /api/flood-window and /api/hazard-window (5 hazards) for P02, P03 and P11 reply as the base commit did (18 hashes; c038 recorded 3 and c137 recorded 5 again, see the comments above)");
  const reader = new Reader(env), P03 = A.P03.location;
  const full = await hazardWindow(reader, P03.latitude, P03.longitude, "extreme_heat"), one = await hazardWindow(reader, P03.latitude, P03.longitude, "extreme_heat", ["ssp585_2050"]);
  eq([Object.keys(one.views), Object.keys(one.notes)], [["ssp585_2050"], ["ssp585_2050"]], "hazardWindow with one view id scores that view only");
  eq([one.views.ssp585_2050, one.notes.ssp585_2050, one.fixed, one.measures, one.legend], [full.views.ssp585_2050, full.notes.ssp585_2050, full.fixed, full.measures, full.legend], "hazardWindow with one view id: that view, its notes and the figures equal the full reply's");
  const wf = await hazardWindow(reader, P03.latitude, P03.longitude, "wildfire"), wf1 = await hazardWindow(reader, P03.latitude, P03.longitude, "wildfire", ["ssp585_2050"]);
  eq([wf1.views.ssp585_2050, wf1.fixed, wf1.notes.ssp585_2050], [wf.views.ssp585_2050, wf.fixed, wf.notes.ssp585_2050], "hazardWindow with one view id: wildfire (its 'raised' digits and fixed figures) equals the full reply's");
  const fr = await floodWindowReply(reader, A.P02.location.latitude, A.P02.location.longitude);
  ok(fr.river instanceof Uint8Array && fr.coastal instanceof Uint8Array && fr.river.length === 7 * 41 * 41, "floodWindowReply gives the river and coastal bytes as Uint8Arrays (7 layers x 41 x 41)");

  // 9. Unchanged: the swap table
  eq(Object.entries(SWAP).map(([k, v]) => [k.codePointAt(0).toString(16), v]), BASE_SWAP, "SWAP (ascii.js) has report.js's 13 entries, unchanged and in order");
}

// 2. PNG bytes: a 3 x 2 image checked against the test's own CRC-32 (the table on 0xEDB88320) and Node's zlib
{
  const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (bytes) => { let c = 0xFFFFFFFF; for (const b of bytes) c = table[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const bytes = await png(3, 2, ["#FFFFFF", "#FF0000", "#0000FF"], Uint8Array.of(0, 1, 2, 2, 1, 0));
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  eq([...bytes.slice(0, 8)], [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A], "png: the signature");
  const chunks = [];
  for (let at = 8; at < bytes.length;) {
    const len = view.getUint32(at), type = String.fromCharCode(...bytes.slice(at + 4, at + 8));
    chunks.push({ type, data: bytes.slice(at + 8, at + 8 + len), crcOk: view.getUint32(at + 8 + len) === crc(bytes.slice(at + 4, at + 8 + len)) });
    at += 12 + len;
  }
  eq(chunks.map((c) => c.type), ["IHDR", "PLTE", "IDAT", "IEND"], "png: the chunks, in order");
  eq([...chunks[0].data], [0, 0, 0, 3, 0, 0, 0, 2, 8, 3, 0, 0, 0], "png: IHDR is 3, 2, bit depth 8, colour type 3, compression, filter and interlace 0");
  eq([...chunks[1].data], [255, 255, 255, 255, 0, 0, 0, 0, 255], "png: PLTE holds the 3 colours, 9 bytes");
  ok(chunks.every((c) => c.crcOk), "png: every chunk's CRC-32 is the test's own");
  eq([...bytes.slice(-12)], [0, 0, 0, 0, 0x49, 0x45, 0x4E, 0x44, 0xAE, 0x42, 0x60, 0x82], "png: the last 12 bytes are IEND");
  eq([...inflateSync(chunks[2].data)], [0, 0, 1, 2, 0, 2, 1, 0], "png: the IDAT inflates (zlib) to a filter byte 0 and the indices of each row");
}

// 7. Rasterising: strokes, dashes and an outline swatch (scale 2, so a pixel is 0.5 point)
{
  const W = 100, run = (items) => rasterise(items, { width: W, height: W, scale: 2 });
  const rowOf = (cv, row, from, to) => Array.from({ length: to - from + 1 }, (_, k) => cv.pixels[row * W + from + k]);
  const r = run([{ t: "rect", x: 10, y: 10, w: 20, h: 20, stroke: "#000000", sw: 1, dash: [3, 2] }]);
  eq(rowOf(r, 20, 20, 36), [1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 0], "dash: a rect's top edge (pixel row 20) is on for columns 20 to 25, off for 26 to 29, on for 30 to 35 and off again at 36");
  eq(rowOf(r, 19, 21, 35), rowOf(r, 20, 21, 35), "dash: the edge covers pixel rows 19 and 20 alike (centres 9.75 and 10.25, within 0.5 of y = 10)");
  eq([r.pixels[18 * W + 24], r.pixels[21 * W + 24], r.pixels[40 * W + 40]], [0, 0, 0], "stroke: the rows just outside the edge, and the inside of the rect, are background");
  const solid = run([{ t: "rect", x: 10, y: 10, w: 20, h: 20, stroke: "#000000", sw: 1 }]);
  eq(rowOf(solid, 20, 20, 36), Array(17).fill(1), "stroke: without a dash the same edge is one run");
  const p = run([{ t: "poly", pts: [[10, 10], [60, 10]], stroke: "#000000", sw: 1, dash: [3, 2] }]), pr = rowOf(p, 20, 20, W - 1);
  ok(pr.includes(0) && pr.includes(1) && pr.join("").includes("111111") && pr.join("").includes("0000"), "dash: a poly with dash [3, 2] has gaps");
  const f = run([{ t: "rect", x: 10, y: 10, w: 5, h: 5, fill: "#FF0000" }, { t: "circle", cx: 40, cy: 40, r: 5, fill: "#00FF00", stroke: "#0000FF", sw: 1 }]);
  eq([f.pixels[20 * W + 20], f.pixels[29 * W + 29], f.pixels[30 * W + 30], f.pixels[19 * W + 19], f.colours], [1, 1, 0, 0, ["#FFFFFF", "#FF0000", "#00FF00", "#0000FF"]], "fill: a rect fills the pixels whose centres it holds (half-open), and the canvas collects colours as it meets them");
  eq([f.pixels[80 * W + 80], f.pixels[70 * W + 80], f.pixels[90 * W + 80], f.pixels[80 * W + 70]], [2, 3, 3, 3], "circle: fill inside and a ring of stroke at the radius");
  const tri = run([{ t: "poly", pts: [[10, 10], [30, 10], [10, 30]], fill: "#FF0000", close: true }]);
  eq([tri.pixels[24 * W + 24], tri.pixels[50 * W + 50]], [1, 0], "fill: a closed poly is filled by the even-odd rule");
  const t = run([{ t: "text", x: 0, y: 14, text: "A", fill: "#000000" }, { t: "text", x: 20, y: 14, text: "A", fill: "#000000", bold: true }]);
  eq([0, 1, 2, 3, 4, 5, 6, 7].map((i) => t.pixels[14 * W + i]), [0, 0, 1, 1, 1, 1, 1, 1], "text: row 0 of 'A' is dots 1 to 3, each dot 2 x 2 pixels, from the top at baseline - 7 dots");
  ok(t.pixels.subarray(28 * W, 29 * W).every((v) => v === 0) && t.pixels.subarray(13 * W, 14 * W).every((v) => v === 0), "text: the glyph sits between 7 dots above the baseline (row 14) and the baseline (row 28)");
  eq([t.pixels[14 * W + 7], t.pixels[14 * W + 8], t.pixels[14 * W + 47], t.pixels[14 * W + 48], t.pixels[14 * W + 49]], [1, 0, 1, 1, 0], "text: bold draws the glyph again one pixel to the right");
  const solidBg = run([]);
  eq([solidBg.colours, solidBg.pixels.every((v) => v === 0)], [["#FFFFFF"], true], "rasterise: with no canvas it makes a white one");
  let tooMany = "";
  try { run(Array.from({ length: 257 }, (_, k) => ({ t: "rect", x: k % 20, y: 0, w: 1, h: 1, fill: "#" + (k + 1).toString(16).padStart(6, "0") }))); } catch (e) { tooMany = e.message; }
  ok(/256 colours/.test(tooMany), "rasterise: a 257th colour is an error");
}

// 8. Font and words (the labels of the maps themselves are checked with the maps)
{
  ok(FONT_5X7.length === 95 && FONT_5X7.every((g) => g.length === 7 && g.every((row) => Number.isInteger(row) && row >= 0 && row < 32)), "font: 95 glyphs of 7 rows of 5 bits");
  eq(FONT_5X7[0], [0, 0, 0, 0, 0, 0, 0], "font: the first glyph is the space");
  eq(new Set(FONT_5X7.map((g) => g.join())).size, 95, "font: no two glyphs are alike");
  eq([printable("Zürich – 5 km"), printable("It’s “fine” ≥ 2"), printable("£5 …"), printable("a" + String.fromCharCode(0x301) + "e"), printable(null)], ["Zurich - 5 km", "It's \"fine\" >= 2", "?5 …", "ae", ""], "printable: swaps, folds accents, keeps the ellipsis (c005), and prints ? for what it cannot");
}


// ---------------------------------------------------------------- c003: the maps (tests 3 to 6, the words of 8, and 10)
{
  const nearly = (a, b, tol, msg) => ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, want ${b}`);
  const reader = new Reader(env), NO_LINES = { coast: [], border: [], drawn: false };
  const REFS = Object.keys(A);                                             // the 12 sample assets, all located
  const at = (ref) => ({ lat: A[ref].location.latitude, lon: A[ref].location.longitude, name: A[ref].name });
  const AM = { lat: -17.004, lon: 179.99, name: "Antimeridian test" };
  const parts = (draw) => ({
    square: draw.items.find((i) => i.t === "rect" && i.stroke === "#111111" && i.sw === 2),
    point: draw.items.find((i) => i.t === "circle"),
    bar: draw.items.find((i) => i.t === "line" && i.y1 === 468),
  });
  const colourAt = (draw, x, y) => {                                       // the fill of the topmost rect that holds the point
    for (let i = draw.items.length - 1; i >= 0; i--) {
      const it = draw.items[i];
      if (it.t === "rect" && it.fill && x >= it.x && x < it.x + it.w && y >= it.y && y < it.y + it.h) return it.fill.toUpperCase();
    }
    return null;
  };
  const WHITE = "#FFFFFF", GREY_BLUE = "#DCE6EE";
  const readPng = (bytes) => {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length), out = { chunks: {} };
    for (let p = 8; p < bytes.length;) { const len = view.getUint32(p); out.chunks[String.fromCharCode(...bytes.subarray(p + 4, p + 8))] = bytes.subarray(p + 8, p + 8 + len); p += 12 + len; }
    const ih = new DataView(out.chunks.IHDR.buffer, out.chunks.IHDR.byteOffset, 13), pl = out.chunks.PLTE;
    out.width = ih.getUint32(0); out.height = ih.getUint32(4);
    out.palette = Array.from({ length: pl.length / 3 }, (_, i) => "#" + [...pl.subarray(3 * i, 3 * i + 3)].map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase());
    out.rows = inflateSync(out.chunks.IDAT);
    out.colour = (col, row) => out.palette[out.rows[row * (out.width + 1) + 1 + col]];
    return out;
  };

  // 3. Geometry: the three worked examples of the spec, within 0.01 point
  const geoOf = (f, p) => ({ k: f.k, kx: f.kx, x0: f.x0, wbox: f.wbox, west: f.west, east: f.east, south: f.south, north: f.north,
    sqX: p.square.x, sqX2: p.square.x + p.square.w, sqY: p.square.y, sqY2: p.square.y + p.square.h, ptX: p.point.cx, ptY: p.point.cy,
    ...(f.bar ? { barKm: f.bar.km, barLen: f.bar.len, barDrawn: p.bar.x2 - p.bar.x1 } : {}) });
  const geo = async (label, who, hazard, view, want, degTol) => {
    const w = await mapWindow(reader, { ...who, hazard, views: [view] }), f = mapFrame(w), got = geoOf(f, parts(hazardMapDraw(w, NO_LINES, { ...who, hazard, view })));
    for (const [k, v] of Object.entries(want)) nearly(got[k], v, ["west", "east", "south", "north"].includes(k) ? degTol : 0.01, `${label} ${k}`);
    return f;
  };
  await geo("example 1 (P02 Rotterdam, coastal flood)", at("P02"), "coastal_flood", "ssp585_2050", { k: 1404.878, kx: 865.815, x0: 92.09, wbox: 295.82, west: 3.768638, east: 4.323029, south: 51.783333, north: 52.125,
    sqX: 236.39, sqX2: 243.61, sqY: 234.15, sqY2: 245.85, ptX: 239.28, ptY: 243.04, barKm: 5, barLen: 63.17, barDrawn: 63.17 }, 1e-5);
  await geo("example 2 (P03 Miami, extreme heat)", at("P03"), "extreme_heat", "ssp585_2050", { k: 112.941, kx: 101.726, x0: 23.83, wbox: 432.34, west: -82.609, east: -77.891,
    sqX: 227.28, sqX2: 252.72, sqY: 225.88, sqY2: 254.12, ptX: 245.92, ptY: 238.68, barKm: 100, barLen: 101.57, barDrawn: 101.57 }, 1e-3);
  const fAm = await geo("example 3 (across the antimeridian)", AM, "temperature_rise", "ssp585_2050", { kx: 108.006, x0: 10.49, wbox: 459.03, west: -182.222, east: -177.778,
    sqX: 226.50, sqX2: 253.50, sqY: 225.88, sqY2: 254.12, ptX: 238.92, ptY: 240.45 }, 1e-3);
  nearly(fAm.latC, -17, 1e-9, "example 3 latC"); nearly(fAm.lonC, -180, 1e-9, "example 3 lonC");
  let inside = 0, total = 0;
  const outside = [];
  for (const who of [...REFS.map(at), AM]) for (const [hazard, view] of [["coastal_flood", "ssp585_2050"], ["extreme_heat", "ssp585_2050"]]) {
    const w = await mapWindow(reader, { ...who, hazard, views: [view] }), p = parts(hazardMapDraw(w, NO_LINES, { ...who, hazard, view }));
    total++;
    if (p.point.cx >= p.square.x && p.point.cx <= p.square.x + p.square.w && p.point.cy >= p.square.y && p.point.cy <= p.square.y + p.square.h) inside++;
    else outside.push(`${who.name} ${hazard}`);
  }
  eq([inside, total, outside], [26, 26, []], "geometry: for the 12 assets and (-17.004, 179.99), on the flood grid and the climate grid, the asset point lies inside the asset's square");

  // 4. Map equals table (draw list), and the words of test 8 for P02, P03 and P11
  const checks = { clim: [0, 0], flood: [0, 0], sea: [0, 0] }, words = { strings: 0, bad: [], lines: 0, tooWide: 0 }, diffs4 = [];
  let noView = 0;
  for (const ref of REFS) {
    const who = at(ref);
    for (const hazard of [...CLIMATE_IDS, "river_flood", "coastal_flood", "sea_level_rise"]) {
      const w = await mapWindow(reader, { ...who, hazard }), kind = CLIMATE_IDS.includes(hazard) ? "clim" : hazard === "sea_level_rise" ? "sea" : "flood";
      for (const h of HORIZONS) {
        if (HAZARDS.find((z) => z.id === hazard).type === "chronic" && !h.family) {
          let e = null;
          try { hazardMapDraw(w, NO_LINES, { ...who, hazard, view: h.id }); } catch (x) { e = x; }
          const noMap = hazard === "sea_level_rise" ? "No Today map: read from the future coastal flood maps; for today see coastal flooding" : "No Today map: changes are measured from 1995-2014";   // c243
          if (e instanceof NoView && e.message === noMap) noView++;
          continue;
        }
        const draw = hazardMapDraw(w, NO_LINES, { ...who, hazard, view: h.id }), p = parts(draw), got = colourAt(draw, p.point.cx, p.point.cy);
        const s = A[ref].scores?.[hazard]?.[h.id], sc = s ? s.score : null;
        const want = kind === "clim" ? (sc ? BANDS[sc].colour : WHITE) : sc >= (kind === "sea" ? 4 : 3) ? BANDS[sc].colour : null;
        const good = want ? got === want : got === WHITE || got === GREY_BLUE;
        checks[kind][1]++;
        if (good) checks[kind][0]++; else diffs4.push(`${ref} ${hazard} ${h.id}: score ${sc}, rect ${got}`);
        if (["P02", "P03", "P11"].includes(ref)) {
          const strings = [draw.title, draw.subtitle, ...draw.legend.map((l) => l.label), ...draw.note], L = pngLayout(draw);
          for (const t of strings) { words.strings++; if (printable(t).includes("?")) words.bad.push(`${ref} ${hazard} ${h.id}: ${t.slice(0, 50)}`); }
          for (const [block, list] of [["title", L.lines.title], ["subtitle", L.lines.subtitle], ["note", L.lines.note]]) for (const t of list) { words.lines++; if (8 + 6 * t.length > 472) words.tooWide++; }
          for (const l of L.lines.legend) { words.lines++; if (18 + 6 * l.text.length > 472) words.tooWide++; }
        }
      }
    }
  }
  eq([checks, diffs4.slice(0, 6)], [{ clim: [1332, 1332], flood: [456, 456], sea: [216, 216] }, []], "map equals table: the rect under the asset point has the band colour of the asset's score in every view (1,332 climate, 456 flood, 216 sea level checks), white or grey-blue where the flood or sea level score comes from the ring");
  eq(noView, 12 * 4, "NoView: the three chronic climate hazards and sea level have no Today map (12 assets x 4)");
  eq([words.bad, words.tooWide], [[], 0], `words: every title, subtitle, legend label and note of P02, P03 and P11 (${words.strings} strings in the 9 hazards and their views) prints with no "?", and no printed line runs past 472 s (${words.lines} lines)`);
  let bad = [null, null];
  try { await hazardMap(reader, { ...at("P02"), hazard: "wind", view: "today" }); } catch (e) { bad[0] = e; }
  try { await hazardMap(reader, { ...at("P02"), hazard: "wildfire", view: "ssp999_2050" }); } catch (e) { bad[1] = e; }
  ok(bad[0] instanceof TypeError && bad[1] instanceof TypeError && !(bad[0] instanceof NoView), "an unknown hazard or view is a TypeError");
  const long = hazardMapDraw(await mapWindow(reader, { ...at("P02"), hazard: "river_flood" }), NO_LINES, { ...at("P02"), name: "N".repeat(80), hazard: "river_flood", view: "today" });
  ok(long.subtitle.startsWith("N".repeat(60) + " (") && long.title === "River flooding, Today", "the asset's name is cut to 60 characters, and the title is the hazard and the view");
  eq([mapFileName("extreme_heat", "ssp585_2050"), mapFileName("river_flood", "today")], ["extreme_heat__ssp585_2050.png", "river_flood__today.png"], "mapFileName: <hazard>__<view>.png");
  // the river flood map can disagree with a score from the 90 m map (c011): the note says so only when the asset used it
  {
    const w = await mapWindow(reader, { ...at("P02"), hazard: "river_flood" }), o = { ...at("P02"), hazard: "river_flood", view: "ssp585_2050" };
    const aq = hazardMapDraw(w, NO_LINES, o), jrc = hazardMapDraw(w, NO_LINES, { ...o, riverMap: "JRC 90 m" }), says = (d) => d.note.some((t) => /reads the 90 m JRC map; these squares are Aqueduct's 1 km map/.test(t));
    eq([says(aq), says(jrc), JSON.stringify(aq.items) === JSON.stringify(jrc.items), aq.meta.river_map, jrc.meta.river_map], [false, true, true, "Aqueduct 1 km", "JRC 90 m"], "river flood note: the 90 m JRC sentence appears with riverMap 'JRC 90 m' and not without it; the squares are the same both ways; meta.river_map carries it");
    const co = hazardMapDraw(await mapWindow(reader, { ...at("P02"), hazard: "coastal_flood" }), NO_LINES, { ...at("P02"), hazard: "coastal_flood", view: "ssp585_2050", riverMap: "JRC 90 m" });
    eq([says(co), co.meta.river_map], [false, null], "the 90 m JRC sentence is for river flood only");
  }
  // an asset near the pole, and one in open sea: both draw
  {
    const pole = { lat: 89.9, lon: 0, name: "Pole" }, d = await hazardMap(reader, { ...pole, hazard: "extreme_heat", view: "ssp585_2050" });
    const win = d.items[1], squares = d.items.slice(2).filter((i) => i.t === "rect" && i.fill);
    ok(d.note.at(-1).startsWith("Drawn wider than true east to west near the pole") && !parts(d).bar && win.fill === WHITE && Math.abs(win.y - (8 * 480) / 17) < 1e-9 && squares.every((i) => i.y >= win.y - 1e-9 && i.y + i.h <= 480 + 1e-9) && Math.abs(win.w - 96) < 1e-9,
      "pole: the cosine is held at 0.2 (the window is 96 points wide), the note says so, there is no scale bar, and the 8 rows past the pole are left out (the window starts at row 8)");
    const sea = await hazardMap(reader, { lat: 30, lon: -40, hazard: "drought", view: "ssp585_2050" });
    ok(sea.meta.own === 0 && parts(sea).square && sea.meta.basemap === "ne10m" && !sea.items.some((i) => i.t === "poly"), "open sea: every square is white and the map still draws; the basemap is read (the Azores' tile 5-14 is listed) and no coast or border line falls in the box");
  }

  // 5. Map equals table (PNG): one pixel inside each asset's square, read back from the PNG itself
  {
    let c5 = 0, t5 = 0, rows5 = {};
    const diffs5 = [], moved5 = [], bare5 = [];
    // The segments of the coast and border lines in the draw list, [x1, y1, x2, y2], that come within 2 points of the asset's square.
    const nearSegs = (draw, sq) => draw.items.filter((i) => i.t === "poly").flatMap((i) => i.pts.slice(1).map((q, k) => [i.pts[k][0], i.pts[k][1], q[0], q[1]]))
      .filter(([x1, y1, x2, y2]) => Math.max(x1, x2) >= sq.x - 2 && Math.min(x1, x2) <= sq.x + sq.w + 2 && Math.max(y1, y2) >= sq.y - 2 && Math.min(y1, y2) <= sq.y + sq.h + 2);
    const segDist = (x, y, [x1, y1, x2, y2]) => {
      const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / l2)) : 0;
      return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy));
    };
    // The pixel of the spec's rule 7: column 480, 2 points under the square's top edge. A flood square is only 7.2 points wide and the
    // marker is as wide, so for an asset whose point sits near that pixel the marker or an outline covers it (P01 coastal flood: the marker's ring);
    // then the test takes the pixel of the square, clear of the outlines and the marker, that is furthest from the asset point. With the
    // coast drawn (c099) a pixel is also clear only when its centre is more than 1 point from every coast and border segment (the widest
    // stroke reaches 0.4 points). null when no pixel of the square is clear.
    const pixelOf = (draw) => {
      const L = pngLayout(draw, 2), half = (draw.meta.n - 1) / 2, yTop = (half * 480) / draw.meta.n, { square: sq, point: pt } = parts(draw), segs = nearSegs(draw, sq);
      const clearPx = (c, r) => { const x = (c + 0.5) / 2, y = (r - L.boxTop + 0.5) / 2; return x >= sq.x + 1.25 && x <= sq.x + sq.w - 1.25 && y >= sq.y + 1.25 && y <= sq.y + sq.h - 1.25 && Math.hypot(x - pt.cx, y - pt.cy) > 3.85 && segs.every((s) => segDist(x, y, s) > 1); };
      let col = 480, row = L.boxTop + Math.floor(2 * (yTop + 2)), moved = false;
      if (!clearPx(col, row)) {
        let far = -1;
        moved = true;
        for (let r = L.boxTop + Math.floor(2 * sq.y); r <= L.boxTop + Math.ceil(2 * (sq.y + sq.h)); r++) for (let c = Math.floor(2 * sq.x); c <= Math.ceil(2 * (sq.x + sq.w)); c++) {
          const d = Math.hypot((c + 0.5) / 2 - pt.cx, (r - L.boxTop + 0.5) / 2 - pt.cy);
          if (clearPx(c, r) && d > far) { far = d; col = c; row = r; }
        }
        if (far < 0) return null;
      }
      return { L, col, row, moved };
    };
    for (const ref of REFS) for (const hazard of ["coastal_flood", "extreme_heat"]) {
      const who = at(ref), view = "ssp585_2050";
      let draw = await hazardMap(reader, { ...who, hazard, view }), pick = pixelOf(draw);
      // c099: when no pixel of the square is clear of the coast, or the spec's pixel is not clear for P02 or P03 (worked example 4), that one
      // map is checked as before the coast was drawn (an empty manifest), so the pixel geometry is tested unchanged. The names are in the summary line.
      if (!pick || (pick.moved && (`${ref} ${hazard}` === "P02 coastal_flood" || `${ref} ${hazard}` === "P03 extreme_heat"))) {
        bare5.push(`${ref} ${hazard}`);
        draw = await hazardMap(reader, { ...who, hazard, view, manifest: { tiles: [] } }); pick = pixelOf(draw);
      }
      const { L, col, row } = pick, img = readPng(await mapPng(draw));
      if (pick.moved) moved5.push(`${ref} ${hazard}`);
      const got = img.colour(col, row);
      const sc = A[ref].scores[hazard][view]?.score ?? null, want = hazard === "extreme_heat" ? (sc ? BANDS[sc].colour : WHITE) : sc >= 3 ? BANDS[sc].colour : null;
      t5++;
      if (img.height === L.height && img.width === L.width && (want ? got === want : got === WHITE || got === GREY_BLUE)) c5++; else diffs5.push(`${ref} ${hazard}: score ${sc}, pixel (${col}, ${row}) ${got}, want ${want}, height ${img.height} of ${L.height}`);
      if (ref === "P02" || ref === "P03") rows5[`${ref} ${hazard}`] = row;
    }
    eq([c5, t5, diffs5], [24, 24, []], "map equals table (PNG): the pixel inside the asset's square, in the PNG itself, has the table's colour (12 assets x coastal flood and extreme heat, 2050 SSP5-8.5), and the PNG is as high as pngLayout says");
    eq([rows5["P02 coastal_flood"], rows5["P03 extreme_heat"]], [550, 533], "worked example 4: P02 coastal flood gives pixel row 550 and P03 extreme heat 533");
    ok(!moved5.includes("P02 coastal_flood") && !moved5.includes("P03 extreme_heat"), `the spec's pixel is used wherever the marker leaves it clear (a different pixel of the square for: ${moved5.join(", ") || "none"})`);
    checks.test5_other_pixel = moved5.length;                                                // shown in the summary line at the end
    checks.test5_without_coast = bare5;                                                      // the maps this test read with an empty manifest (c099), named in the summary line
  }

  // 6. Basemap reading: a tile written to a temporary folder, read through fakeEnv
  {
    const dir = mkdtempSync(join(tmpdir(), "afc-basemap-"));
    try {
      const q = (v, o) => Math.floor((v - o) * 2000 + 0.5), tileBytes = (recs) => gzipSync(Buffer.from(Int16Array.from(recs.flat()).buffer));
      mkdirSync(join(dir, "basemap", "ne10m"), { recursive: true });
      // tile 3-18 (west 0, south 50): a coast of 3 vertices, a border across the whole box, one more coast line far from it
      const coast = [[4.0, 51.5], [4.05, 51.75], [4.00012, 51.80033]], cross = [[3.0, 51.9], [5.0, 51.9]], far = [[8.0, 58.0], [8.5, 58.5]];
      writeFileSync(join(dir, "basemap", "ne10m", "3-18.bin"), tileBytes([[1, 3, ...coast.flatMap(([lo, la]) => [q(lo, 0), q(la, 50)])], [2, 2, ...cross.flatMap(([lo, la]) => [q(lo, 0), q(la, 50)])], [1, 2, ...far.flatMap(([lo, la]) => [q(lo, 0), q(la, 50)])]]));
      // tile 10-35 (west 170, south -20): one coast vertex pair near the antimeridian
      writeFileSync(join(dir, "basemap", "ne10m", "10-35.bin"), tileBytes([[1, 2, q(179.5, 170), q(-19, -20), q(179.75, 170), q(-18.5, -20)]]));
      let requests = 0;
      const env6 = fakeEnv(pathToFileURL(dir + "/")), fetch0 = env6.ASSETS.fetch;
      env6.ASSETS.fetch = async (req) => { requests++; return fetch0(req); };
      const reader6 = new Reader(env6), manifest = { tiles: ["3-18", "10-35"] };
      const w02 = await mapWindow(reader, { ...at("P02"), hazard: "coastal_flood" }), box02 = mapFrame(w02);
      const lines = await basemapFor(reader6, box02, manifest);
      eq([lines.drawn, lines.coast.length, lines.border.length], [true, 2, 1], "basemap: tile 3-18 reads back as 2 coast lines and 1 border, drawn");
      ok(lines.coast[0].every((v, i) => Math.abs(v[0] - coast[i][0]) <= 1 / 4000 && Math.abs(v[1] - coast[i][1]) <= 1 / 4000), "basemap: a run from (4.0, 51.5) to (4.1, 52.0) reads back to within 1/4000 degree");
      eq([lines.border[0].map((v) => v[0]), lines.border[0].map((v) => v[1])], [[3, 5], [51.9, 51.9]], "basemap: the border's vertices read back");
      const d = hazardMapDraw(w02, lines, { ...at("P02"), hazard: "coastal_flood", view: "ssp585_2050" }), polys = d.items.filter((i) => i.t === "poly");
      const coastPolys = polys.filter((i) => i.stroke === "#3C4650"), borderPolys = polys.filter((i) => i.stroke === "#6b7785");
      ok(coastPolys.length === 1 && coastPolys[0].sw === 0.8 && borderPolys.length === 1 && borderPolys[0].sw === 0.6 && JSON.stringify(borderPolys[0].dash) === "[3,2]", "basemap: the coast is drawn in #3C4650 at 0.8, the border in #6b7785 at 0.6 dashed [3, 2], and a line outside the box is dropped");
      ok(polys.every((i) => i.pts.every(([x, y]) => x >= 0 && x <= 480 && y >= 0 && y <= 480)) && borderPolys[0].pts[0][0] === 0 && borderPolys[0].pts.at(-1)[0] === 480, "basemap: lines are clipped to the box, and one that crosses it is cut at the edges");
      eq([d.meta.basemap, d.note.at(-2).startsWith("Coast and borders: Natural Earth 1:10m (public domain), generalised")], ["ne10m", true], "basemap: with the coast drawn, the map says where it is from");
      // a box across 180 degrees reads tile 35 with -360 added, and only the listed tiles are read
      requests = 0;
      const wAm = await mapWindow(reader, { ...AM, hazard: "temperature_rise", views: ["ssp585_2050"] }), boxAm = mapFrame(wAm), across = await basemapFor(reader6, boxAm, manifest);
      eq([requests, across.drawn, across.coast.length], [1, true, 1], "basemap: a box across 180 degrees makes one request (tile 10-35 is listed, 10-0 is not) and reads one line");
      nearly(across.coast[0][0][0], 179.5 - 360, 1 / 4000, "basemap: tile 35 is read with -360 added (179.5 becomes -180.5)"); nearly(across.coast[0][1][1], -18.5, 1 / 4000, "basemap: its latitude");
      requests = 0;
      eq([(await basemapFor(reader6, boxAm, { tiles: ["3-18"] }))], [{ coast: [], border: [], drawn: true }], "basemap: a box touching no listed tile gives drawn true and no lines");
      eq(requests, 0, "basemap: and makes no request");
      eq(await basemapFor(reader6, boxAm, { tiles: [] }), { coast: [], border: [], drawn: false }, "basemap: an empty manifest gives drawn false");
      // an empty manifest, a missing tile and a tile that fails
      const real = await hazardMap(reader, { ...at("P02"), hazard: "coastal_flood", view: "ssp585_2050", manifest: { tiles: [] } });
      eq([real.meta.basemap, real.note.at(-2)], [null, "Coast and borders not drawn."], "basemap: with an empty manifest the map says 'Coast and borders not drawn.' and meta.basemap is null");
      const emptyDir = mkdtempSync(join(tmpdir(), "afc-basemap-empty-"));
      try {
        const missing = await basemapFor(new Reader(fakeEnv(pathToFileURL(emptyDir + "/"))), box02, manifest), dm = hazardMapDraw(w02, missing, { ...at("P02"), hazard: "coastal_flood", view: "ssp585_2050" });
        eq([missing, dm.meta.basemap, dm.note.at(-2)], [{ coast: [], border: [], drawn: false }, null, "Coast and borders not drawn."], "basemap: a listed tile that is missing (404) gives drawn false, meta.basemap null and the same note");
      } finally { rmSync(emptyDir, { recursive: true, force: true }); }
      const broken = { ASSETS: { fetch: async () => new Response("boom", { status: 500 }) } };
      eq(await basemapFor(new Reader(broken), box02, manifest), { coast: [], border: [], drawn: false }, "basemap: a listed tile whose read throws gives drawn false");
      // the clipper
      eq([clipSegment(10, 10, 20, 20).slice(0, 4), clipSegment(-10, -10, -5, -5), clipSegment(-10, 240, 10, 240).slice(0, 4), clipSegment(240, -50, 240, 600).slice(0, 4)], [[10, 10, 20, 20], null, [0, 240, 10, 240], [240, 0, 240, 480]],
        "clipper: a segment inside is kept, one outside is dropped, and one crossing an edge is cut at the edge");
      eq(clipLine([[10, 10], [20, 20], [30, 10]]).length, 1, "clipper: consecutive kept segments stay one run");
      eq(clipLine([[10, 10], [500, 10], [500, 20], [20, 20]]).map((r) => r.map((p) => p.join(",")).join(" ")), ["10,10 480,10", "480,20 20,20"], "clipper: a line that leaves the box and comes back is two runs, each ending at the edge");
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }

  // 7 (legend). A legend entry { shape: "outline", dash: [3, 2] } is an unfilled square with gaps
  {
    const cv = rasterise(legendSwatch({ label: "x", colour: "#111111", shape: "outline", dash: [3, 2] }, 10, 10), { width: 60, height: 60, scale: 2 });
    const top = Array.from({ length: 14 }, (_, k) => cv.pixels[20 * 60 + 20 + k]);
    ok(cv.pixels[27 * 60 + 27] === 0 && top.includes(0) && top.includes(1), "legend: an outline entry with a dash is an unfilled 7 x 7 square with gaps; its centre is the background");
    const sw = rasterise(legendSwatch({ label: "x", colour: "#FFFFFF", shape: "rect" }, 10, 10, 2), { width: 60, height: 60, scale: 2 });
    ok(sw.pixels[20 * 60 + 25] === 1 && sw.pixels[27 * 60 + 27] === 0 && sw.colours.length === 2, "legend: a white rect swatch shows its one-pixel muted border");
  }

  // 10. The PNGs for Nick, and their times
  {
    // The folder is gitignored. The fleet's sandbox lets a test write to a temporary folder only, so there the PNGs go to one of
    // those and are removed again: the timings and sizes are what such a run keeps.
    let out = new URL("./out/maps/", import.meta.url), where = "test/out/maps", temp = null;
    try { mkdirSync(out, { recursive: true }); writeFileSync(new URL(".probe", out), ""); rmSync(new URL(".probe", out), { force: true }); } catch { temp = mkdtempSync(join(tmpdir(), "afc-maps-")); out = pathToFileURL(temp + "/"); where = "a temporary folder (test/out is not writable here)"; }
    const list = [["P02", "coastal_flood", "ssp585_2050"], ["P02", "sea_level_rise", "ssp585_2100"], ["P03", "tropical_cyclone", "today"], ["P05", "extreme_heat", "ssp585_2050"],
      ["P06", "precipitation_change", "ssp585_2100"], ["P07", "river_flood", "today"], ["P11", "wildfire", "ssp585_2050"], ["AM", "temperature_rise", "ssp585_2050"]];
    const lines = [];
    await mapPng(hazardMapDraw(await mapWindow(reader, { ...at("P05"), hazard: "extreme_heat", views: ["ssp585_2050"] }), NO_LINES, { ...at("P05"), hazard: "extreme_heat", view: "ssp585_2050" }));   // warm up
    let all = 0, written = 0;
    for (const [ref, hazard, view] of list) {
      const who = ref === "AM" ? AM : at(ref), t0 = performance.now();
      const draw = await hazardMap(reader, { ...who, hazard, view }), t1 = performance.now(), bytes = await mapPng(draw), t2 = performance.now();
      writeFileSync(new URL(`${ref}__${mapFileName(hazard, view)}`, out), bytes);
      const img = readPng(bytes);
      lines.push(`${ref} ${hazard} ${view}: hazardMap + mapPng ${(t2 - t0).toFixed(1)} ms, mapPng ${(t2 - t1).toFixed(1)} ms, ${bytes.length} bytes, ${img.palette.length} colours, ${img.width} x ${img.height}`);
      all += bytes.length; written++;
    }
    for (const [ref, hazard] of [["P02", "coastal_flood"], ["P05", "extreme_heat"]]) {            // c005 draws many views from one window
      const who = at(ref), t0 = performance.now(), w = await mapWindow(reader, { ...who, hazard }), t1 = performance.now();
      let views = 0, bytes = 0;
      for (const h of HORIZONS) { bytes += (await mapPng(hazardMapDraw(w, NO_LINES, { ...who, hazard, view: h.id }))).length; views++; }
      lines.push(`all ${views} views of ${ref} ${hazard} from one window: window ${(t1 - t0).toFixed(1)} ms, then draw and png of all views ${(performance.now() - t1).toFixed(1)} ms, ${bytes} bytes`);
    }
    writeFileSync(new URL("timings.txt", out), lines.join("\n") + "\n");
    if (temp) rmSync(temp, { recursive: true, force: true });
    ok(written === 8 && all > 8 * 1000, `the PNGs for Nick: ${written} maps written to ${where} (${all} bytes)`);
    console.log(`ok   maps: ${written} PNGs written to ${where} (${all} bytes), with timings.txt; table checks ${JSON.stringify(checks)}`);
    for (const l of lines) console.log("     " + l);
  }
}

console.log(failures ?`\n${failures} check(s) failed, ${passed} passed` : `\nAll ${passed} checks passed`);
process.exit(failures ? 1 : 0);
