// Unit and integration tests that need no server and no network: the worker's modules run in Node against the
// real hazard grids in public/grids (test/env.mjs stands in for the ASSETS and EXPORTS bindings).
//   node test/unit.mjs
import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import { mapHeaders, cleanAssets } from "../src/input.js";
import { parseCoords, coordsOf, countryCode, locateAll, choosePlace, searchText, NOMINATIM } from "../src/geocode.js";
import { screenPortfolio, buildResult, METHOD } from "../src/screen.js";
import { HAZARDS } from "../src/hazards.js";
import { toCsv, toXlsx } from "../src/exports.js";
import { buildPdf } from "../src/report.js";
import { handleApi, serveExport } from "../src/api.js";
import { handleMcp, textServer, CARD_URI } from "../src/tool.js";
import { serveDemo, SAMPLE_ASSETS } from "../src/demo.js";
import { REPORT, HORIZONS } from "../src/config.js";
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
const fi = I.floodImpact([0.3, 0.6, 0.9, 1.2, 1.8, 2.6], { cls: I.assetClass("Office"), region: "AS" });
const fp = I.floodImpact([0.3, 0.6, 0.9, 1.2, 1.8, 2.6], { cls: I.assetClass("Office"), region: "AS", protection: 100 });
ok(fi.ead > fp.ead && fp.ead > 0 && fp.downtime_days < fi.downtime_days, "flood protection lowers damage and downtime");
eq(I.floodImpact([0, 0, 0, 0, 0, 0], { cls: I.assetClass("Office"), region: "EU" }).ead, 0, "dry site has no flood damage");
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

console.log(failures ? `\n${failures} check(s) failed, ${passed} passed` : `\nAll ${passed} checks passed`);
process.exit(failures ? 1 : 0);
