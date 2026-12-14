// Unit and integration tests that need no server and no network: the worker's modules run in Node against the
// real hazard grids in public/grids (test/env.mjs stands in for the ASSETS and EXPORTS bindings).
//   node test/unit.mjs
import { readFileSync } from "node:fs";
import { inflateRawSync, gzipSync } from "node:zlib";
import { mapHeaders, cleanAssets } from "../src/input.js";
import { parseCoords, coordsOf, countryCode, locateAll, choosePlace, searchText, NOMINATIM } from "../src/geocode.js";
import { screenPortfolio, buildResult, METHOD, jrcPick } from "../src/screen.js";
import { HAZARDS, viewOf, scoreLocation, FLOOD_DEPTH_BANDS_M } from "../src/hazards.js";
import { Reader, GRIDS, floodWindowGeometry } from "../src/grids.js";
import { floodSquare, floodSquares, floodFill, floodTip } from "../src/charts.js";
import { testPoints, tilesFor } from "../scripts/tile-set.mjs";
import { toCsv, toXlsx } from "../src/exports.js";
import { buildPdf } from "../src/report.js";
import { handleApi, serveExport } from "../src/api.js";
import { handleMcp, textServer, CARD_URI, appHtml } from "../src/tool.js";
import { serveDemo, SAMPLE_ASSETS } from "../src/demo.js";
import { REPORT, HORIZONS, ATTRIBUTION } from "../src/config.js";
import * as I from "../src/impacts.js";
import { fakeEnv } from "./env.mjs";
let failures = 0, passed = 0;
const ok = (cond, msg) => { if (cond) { passed++; } else { failures++; console.log("FAIL", msg); } };
const eq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), `${msg}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);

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
eq(cleanAssets([{ name: "B", lat: 1, lon: 2, revenue: "$2.5m" }]).assets[0].revenue, 2.5, "revenue column parsed as a number");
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

// ---------------------------------------------------------------- impact functions (reference values from research/v2-damage-disruption-var.md)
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
eq(I.assetClass("DC").label, "Office (assumed: no type given)", "a bare DC shows as an assumed office (c068)");
// Hospitals (Hazus COM6) are their own class; clinics and medical offices (COM7) keep the office months
eq(["City Hospital", "Hospitals", "Hospitality suite", "Medical centre", "Clinic", "Healthcare", "Care home"].map((t) => I.assetClass(t).key),
  ["hospital", "hospital", "hotel", "healthcare", "healthcare", "healthcare", "residential"], "hospital and clinic asset type classes");
eq([I.assetClass("Hospital").hazus, I.assetClass("Clinic").hazus, I.assetClass("Clinic").label], ["COM6", "COM7", "Clinic and medical office"], "hospital COM6, clinic COM7 and its label");
eq(I.CLASS_LIST.length, 10, "ten asset classes");
const fi = I.floodImpact([0.3, 0.6, 0.9, 1.2, 1.8, 2.6], { cls: I.assetClass("Office"), region: "AS" });
const fp = I.floodImpact([0.3, 0.6, 0.9, 1.2, 1.8, 2.6], { cls: I.assetClass("Office"), region: "AS", protection: 100 });
ok(fi.ead > fp.ead && fp.ead > 0 && fp.downtime_days < fi.downtime_days, "flood protection lowers damage and downtime");
eq(I.floodImpact([0, 0, 0, 0, 0, 0], { cls: I.assetClass("Office"), region: "EU" }).ead, 0, "dry site has no flood damage");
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
  near(down("Retail park", 2, 0.6), 668.8, 1e-9, "Retail total loss at 2 m takes the 22-month repair, not 18");
  near(down("Data centre", 1, 0.2), 547.2, 1e-9, "Data centre 0-1.2 m: 18 months");
  near(down("Data centre", 2, 0.3), 729.6, 1e-9, "Data centre 1.2-2.4 m: 24 months");
  near(down("Data centre", 4, 0.3), 729.6, 1e-9, "Data centre at 3.7 m or deeper: 33 months, capped at 24");
  near(down("Chemical plant", 1, 0.2), 182.4, 1e-9, "Industrial: 6 months");
  near(down("Chemical plant", 4, 0.6), 182.4, 1e-9, "Industrial total loss: 6 months");
  near(down("Winery", 1, 0.2), 197.6, 1e-9, "Agricultural: 6.5 months");
  near(down("Office", 0, 0), 0, 1e-9, "no depth, no downtime");
  // worked example: 0.3 to 2.6 m at 2 to 1000 years, office, Asia commercial curve
  const dtA = [0.3, 0.6, 0.9, 1.2, 1.8, 2.6];
  const fw = I.floodImpact(dtA, { cls: I.assetClass("Office"), region: "AS" });
  near(fw.downtime_days, 191.3756, 1e-6, "office worked example: flood downtime days a year");
  near(fw.ead, 0.12076908, 1e-9, "office worked example: expected annual damage is unchanged by the downtime");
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
  const typeOf = { hotel: "Hotel", data_centre: "Data centre", warehouse: "Warehouse", residential: "Block of flats", industrial: "Chemical plant",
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
ok(Math.abs(I.presentValue({ 2026: 1, 2090: 1 }, 2050) - 17.06) < 0.05, "present value of 1 a year 2026-2050 at 3.5%");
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
  for (const h of HORIZONS) {
    const max = Math.max(...HAZARDS.map((z) => a.scores[z.id][h.id]?.score || 0));
    eq(a.overall[h.id].score, max, `${a.name}: overall ${h.id} is the highest hazard score`);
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
ok(A.P01.region.river_protection >= 1000, "London: Thames protection 1 in 1000 years or more (FLOPROS)");
ok(A.P01.scores.river_flood.today.impact.ead <= (A.P01.scores.river_flood.today.impact.ead_unprotected ?? A.P01.scores.river_flood.today.impact.ead), "London: protected river damage no higher than unprotected");
ok(res.full.summary.pv.ssp585.value_2050 > res.full.summary.pv.ssp126.value_2050 * 0.9, "portfolio PV to 2050: SSP5-8.5 not far below SSP1-2.6");
ok(HORIZONS.length === 19 && A.P05.scores.extreme_heat.rcp85_2100 && A.P05.scores.extreme_heat.rcp85_2100.notes, "RCP views exist and flag SSP stand-ins");
ok(res.text.includes("Screened 12 assets") && res.text.includes("indicative"), "model text");
ok(JSON.stringify(res.compact).length < 20000, `compact result for the model is small (${JSON.stringify(res.compact).length} chars)`);
console.log(`ok   screening: 12 assets in ${ms} ms; ${res.full.summary.by_horizon["ssp585_2050"].high_or_above} High or above in 2050 SSP5-8.5; expected damage ${Math.round(res.full.summary.by_horizon.ssp585_2050.eal).toLocaleString("en-GB")} a year`);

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
ok(["Hospital", "COM6", "Clinic and medical office", "COM7"].every((t) => new RegExp(`<t[^>]*>${t}</t>`).test(xf["xl/worksheets/sheet5.xml"])) && !/<t[^>]*>Healthcare<\/t>/.test(xf["xl/worksheets/sheet5.xml"]),
  "xlsx Method sheet lists Hospital (COM6) and Clinic and medical office (COM7)");
const pdf = await buildPdf({ result: res.full, image: null, reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: "https://example" });
ok(Buffer.from(pdf.slice(0, 5)).toString() === "%PDF-" && pdf.length > 5000, `PDF built (${pdf.length} bytes)`);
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
ok(/\| 2100, RCP8\.5 \|/.test(md) && /\| Phoenix hub \| United States \|/.test(md), "text client: every view in the portfolio table, assets in rows");
ok(/Heat 5 Very high \(\d+ days a year above 35 C/.test(md), "text client: High scores explained with the measured value");
ok(/Present value of expected losses .*SSP5-8\.5: [\d,]+ to 2050/.test(md), "text client: present value of losses by scenario");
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
const [, , limFlood, limCoast, limWind] = METHOD.limits;
ok(METHOD.limits.length === 8, "method limits: eight items");
ok(METHOD.limits.every((l) => !l.includes("implicit in the global model")), "method limits: no claim that the coastal maps assume no defences");
ok(["the flood scores use those depths", "lower only the flood damage", "FLOPROS", "0.75 degree", "else none"].every((s) => limFlood.includes(s)),
  "method limits: item 3 says the scores use unprotected depths and what FLOPROS lowers, with the 0.75 degree spread");
ok(limCoast.includes("waves") && limCoast.includes("subsidence"), "method limits: item 4 says the coastal maps leave out waves and have no subsidence today");
ok(limWind.includes("tropical cyclones only") && limWind.includes("Extratropical windstorms"), "method limits: item 5 says wind is tropical cyclones only");
ok(METHOD.impacts.includes("loss given fire. Disruption:") && !METHOD.impacts.includes('" +'), "method impacts: no stray quote and plus sign between fire and disruption");
ok(METHOD.impacts.includes("x 40% (a typical labour share") && !METHOD.impacts.includes("${"), "method impacts: labour share still filled in from config");
ok(METHOD.impacts.includes("within 0.75 degree"), "method impacts: coastal standard can come from within 0.75 degree");
ok(METHOD.impacts.includes("full restoration times for floods") && METHOD.impacts.includes("recovery times for wind and fire") && !METHOD.impacts.includes("restoration and recovery times"),
  "method impacts: flood downtime is the full Hazus restoration time");
ok(HAZARDS.find((h) => h.id === "coastal_flood").impact.includes("within 0.75 degree"), "coastal flooding impact text: standard can come from within 0.75 degree");
ok(![...METHOD.limits, METHOD.impacts, md].some((s) => s.includes(EM_DASH)), "method texts and text client report: no em dash");
ok(md.includes("not the flood scores") && md.includes("Wind is tropical cyclones only"), "text client: protection does not change scores; wind is tropical cyclones only");
console.log("ok   method and limits wording");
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

  // 1. P02 Rotterdam: the worked example's geometry, and the centre bytes are the depths the score reads
  const w1 = await reader.floodWindow(51.952, 4.045, 20);
  eq([w1.r0, w1.c0, w1.n, w1.river.length, w1.coastal.length], [4545, 22065, 41, 11767, 11767], "flood window P02: first row, first column, width and bytes per family");
  ok(Math.abs(w1.north - 52.125) < 1e-9 && Math.abs(w1.west - 3.875) < 1e-9, `flood window P02: north-west corner ${w1.north}, ${w1.west}`);
  const pt = await reader.floodPoint(51.952, 4.045);
  let bad = 0;
  for (const [fam, , k] of FAM) w1.layers.forEach((name, li) => {
    const d = pt[k][name][I100];
    if (w1[fam][li * PER + MID * N + MID] !== (d == null ? 255 : Math.round(d * 10))) bad++;
  });
  eq(bad, 0, "flood window P02: centre byte of all 7 layers, both families, equals the depth floodPoint reads");
  for (const [fam, id] of FAM) {
    console.log(`     P02 ${fam} centre bytes (dm): ` + w1.layers.map((name, li) => `${name}=${w1[fam][li * PER + MID * N + MID]}`).join(" "));
    console.log(`     P02 ${id} scores: ` + ["today", "ssp245_2030", "ssp245_2050", "ssp245_2100", "ssp585_2030", "ssp585_2050", "ssp585_2100"]
      .map((h) => `${h}[${viewOf(HORIZONS.find((x) => x.id === h)).flood}] ${A.P02.scores[id][h].score} (${A.P02.scores[id][h].value} m)`).join("; "));
  }

  // 2. The map and the score agree: 12 assets x 19 horizons x 2 families
  let agree = 0, total = 0;
  for (const a of res.full.assets) for (const [fam, id] of FAM) for (const h of HORIZONS) {
    const win = wins[a.ref], s = a.scores[id][h.id], li = win.layers.indexOf(win.views[h.id].layer), at = (i, j) => win[fam][li * PER + i * N + j];
    const ring = [-1, 0, 1].some((di) => [-1, 0, 1].some((dj) => at(MID + di, MID + dj) >= 1 && at(MID + di, MID + dj) <= 254));
    const centre = bandOfByte(at(MID, MID), win.bands_dm);
    const good = s.score >= 3 ? centre === s.score : s.score === 2 ? centre === 0 && ring : !ring;
    total++; if (good) agree++; else console.log(`     disagree: ${a.ref} ${id} ${h.id} score ${s.score}, centre band ${centre}, ring wet ${ring}`);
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
  // Every byte of a window is what floodAt reads at that cell (rows past the poles are 255; columns wrap)
  const crossCheck = async (win) => {
    let good = 0;
    for (const [fam, , k] of FAM) for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const rr = win.r0 + i, cc = (((win.c0 + j) % 43200) + 43200) % 43200;
      const at = rr < 0 || rr >= 21600 ? null : await reader.floodAt(k, rr, cc);
      win.layers.forEach((name, li) => { const d = at ? at[name][I100] : null; if (win[fam][li * PER + i * N + j] === (d == null ? 255 : Math.round(d * 10))) good++; });
    }
    return good;
  };
  eq([await crossCheck(wins.P02), await crossCheck(am), await crossCheck(north)], [2 * 7 * PER, 2 * 7 * PER, 2 * 7 * PER],
    "flood window: every byte at P02, at 179.99 and at 89.95 equals what floodAt reads at the same cell");
  if (edge) {
    const wetBytes = [wins.EDGE.river, wins.EDGE.coastal].reduce((t, b) => t + b.filter((v) => v >= 1 && v <= 254).length, 0);
    ok(wetBytes > 0, `flood window near 180 degrees (${edge[0].toFixed(4)}, ${edge[1].toFixed(4)}): holds ${wetBytes} depth bytes`);
    console.log(`     flood window near 180 degrees: centre ${edge[0].toFixed(4)}, ${edge[1].toFixed(4)}, ${wetBytes} depth bytes (1 to 254) in the 2 x 7 x 1,681`);
    eq(await crossCheck(wins.EDGE), 2 * 7 * PER, "flood window near 180 degrees: every byte equals what floodAt reads at the same cell");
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
  ok(["/api/flood-window", "data-flood", "fl-year", "flood-cells", "flood-asset", "flood-ring"].every((s) => cardHtml.includes(s)), "the card carries the flood bar, the route call and the three map layers");
  console.log("ok   card: scripts parse, flood bar and layers present");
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
  const make = new Function("S", "BANDS", "horizon", "esc", "maplibregl", "map", "geojson", "sizeKey",
    "var popup = null, popupFor = null;\n" + body.join("\n") +
    "\nreturn { updateMarkers: updateMarkers, showPopup: showPopup, closePopup: closePopup, popup: function () { return popup; } };");
  const c = make(S, BANDS, (id) => ({ label: labels[id] }), (x) => String(x), { Popup: FakePopup },
    { getSource: () => ({ setData() {} }) }, () => ({}), () => {});
  c.showPopup(S.result.assets[0]);
  ok(c.popup().html.includes("Very high overall, 2100, SSP5-8.5"), `popup: opens on the view on show: ${c.popup().html}`);
  S.horizon = "rcp45_2030"; c.updateMarkers();
  ok(c.popup().isOpen() && c.popup().html.includes("Medium overall, 2030, RCP4.5") && !c.popup().html.includes("2100"),
    `popup: a change of year and scenario redraws it: ${c.popup().html}`);
  c.popup().remove(); S.horizon = "ssp585_2100"; c.updateMarkers();
  ok(!c.popup().isOpen(), "popup: one the user closed stays closed when the view changes");
  c.showPopup(S.result.assets[0]); S.result = { assets: [] }; c.updateMarkers();
  ok(c.popup() === null, "popup: closes when its asset has gone from the result");
  ok(/closePopup\(\)/.test(fnSrc("setResult")), "popup: a new screening closes the old asset's popup");
  console.log("ok   card: the asset popup follows the year and scenario, and closes with a new screening");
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

console.log(failures ? `\n${failures} check(s) failed, ${passed} passed` : `\nAll ${passed} checks passed`);
process.exit(failures ? 1 : 0);
