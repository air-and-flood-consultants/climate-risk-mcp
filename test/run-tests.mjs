// End-to-end test against a running worker, using the official MCP client SDK.
//   npm run dev:slim      (in one terminal; serves the grid tiles the tests need)
//   npm run test:e2e      (in another)
//   MCP_URL=https://<worker>/mcp npm run test:e2e    (against a deployed worker)
// Uses the network for three address searches (Nominatim), as the live service does.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const URL_ = process.env.MCP_URL || "http://127.0.0.1:8806/mcp";
const BASE = URL_.replace(/\/mcp$/, "");
let failures = 0;
const fail = (m) => { failures++; console.log("FAIL", m); };
const okl = (m) => console.log("ok  ", m);

const client = new Client({ name: "afc-test", version: "1.0.0" });
await client.connect(new StreamableHTTPClientTransport(new URL(URL_)));
const { tools } = await client.listTools();
const tool = tools[0];
if (tool?.name !== "screen_climate_risk") fail(`tool ${tool?.name}`); else okl(`connected to ${client.getServerVersion()?.name} ${client.getServerVersion()?.version}; tool ${tool.name}`);
const card = await client.readResource({ uri: tool._meta["openai/outputTemplate"] });
const csp = card.contents[0]._meta?.["openai/widgetCSP"] || {};
if (!card.contents[0].text.includes("maplibre") || !csp.resource_domains?.includes("https://tiles.openfreemap.org")) fail("card or CSP"); else okl(`card ${tool._meta["openai/outputTemplate"]} (${card.contents[0].text.length} chars), CSP ${csp.connect_domains.join(" ")}`);

// 1. no assets -> upload card
const up = await client.callTool({ name: tool.name, arguments: {} });
if (up.structuredContent?.mode !== "upload") fail("no assets should open the upload card"); else okl("no assets -> upload card");

// 2. assets in the chat, with an address and two bare place names to look up ("Manila" as Claude passed it on
//    4 Dec 2026, address and city both "Manila", once found in California; "Cambridge" fits two countries)
const t0 = Date.now();
const r = await client.callTool({ name: tool.name, arguments: { assets: [
  { name: "Phoenix hub", latitude: 33.4373, longitude: -112.0078 },
  { name: "Rotterdam DC", latitude: 51.952, longitude: 4.045 },
  { name: "Zurich office", address: "Bahnhofstrasse 45, Zurich", country: "Switzerland" },
  { name: "Mid-Atlantic buoy", latitude: 30, longitude: -40 },
  { name: "Manila site", address: "Manila", city: "Manila" },
  { name: "Cambridge lab", address: "Cambridge" },
] } });
const full = r._meta?.full;
const by = Object.fromEntries((full?.assets || []).map((a) => [a.name, a]));
if (!full) fail("no full result in _meta");
else {
  if (by["Phoenix hub"].scores.extreme_heat.today.score !== 5) fail("Phoenix heat should be 5");
  const z = by["Zurich office"];
  if (!z.location || z.location.precision === "coordinates" || Math.abs(z.location.latitude - 47.37) > 0.05) fail(`Zurich address lookup: ${JSON.stringify(z.location || z.problem)}`);
  else if (z.country !== "Switzerland") fail(`Zurich country ${z.country}`);
  if (!by["Mid-Atlantic buoy"].problem) fail("a point at sea should be reported, not scored");
  const mn = by["Manila site"];
  if (mn.country !== "Philippines" || Math.abs((mn.location?.latitude ?? 0) - 14.59) > 0.05 || mn.location?.precision !== "city centre") fail(`Manila: ${JSON.stringify(mn.location || mn.problem)} ${mn.country}`);
  if (by["Cambridge lab"].location || !/more than one country/.test(by["Cambridge lab"].problem || "")) fail(`Cambridge should be refused as ambiguous: ${JSON.stringify(by["Cambridge lab"].location || by["Cambridge lab"].problem)}`);
  const ph = by["Phoenix hub"].risk;
  if (!(ph?.per?.today?.heat_lost_days > 0) || !(ph.per.ssp585_2100.heat_lost_days > ph.per.today.heat_lost_days)) fail(`Phoenix heat days lost ${JSON.stringify(ph?.per?.today)}`);
  if (!by["Phoenix hub"].scores.temperature_rise.rcp85_2100 || !by["Phoenix hub"].scores.temperature_rise.ssp126_2050) fail("RCP and SSP1-2.6 views missing");
  okl(`Manila found as "${(mn.location?.found_as || "").slice(0, 50)}" (${mn.location?.precision}); Cambridge: ${by["Cambridge lab"].problem?.slice(0, 60)}`);
  okl(`6 assets via the tool in ${Date.now() - t0} ms: Phoenix heat ${by["Phoenix hub"].scores.extreme_heat.today.score}, Zurich found as "${(z.location?.found_as || "").slice(0, 50)}" (${z.location?.precision}), buoy: ${by["Mid-Atlantic buoy"].problem?.slice(0, 40)}`);
}
if (!/Screened 6 assets/.test(r.content?.[0]?.text || "")) fail("model text");
if (!/Located from a place name only[^\n]*Manila site \(Manila, [^\n]*Philippines\)/.test(r.content?.[0]?.text || "")) fail("model text should say Manila site was located from the place name");

// 3. the card's own calls: screen an upload, then CSV / Excel / PDF downloads
const post = (p, b) => fetch(BASE + p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) }).then((x) => x.json());
const s = await post("/api/screen", { assets: [{ name: "London", latitude: 51.5049, longitude: -0.0195 }, { name: "Paris", latitude: 48.85, longitude: 2.35 }] });
if (s.structured?.assets?.length !== 2) fail(`/api/screen ${JSON.stringify(s).slice(0, 200)}`); else okl("/api/screen: 2 assets");
// c216: a multiple is not taken for a currency code, and a code on the runtime's list is read. This shows the Worker has the list.
const m = await post("/api/screen", { assets: [{ name: "London", latitude: 51.5049, longitude: -0.0195, value: "12 mdr kr" }, { name: "Paris", latitude: 48.85, longitude: 2.35, value: "1,200,000 SEK" }] });
const money = [m.structured?.assets?.map((a) => a.value), m.structured?.unread];
if (JSON.stringify(money) !== JSON.stringify([[null, 1200000], { count: 1, first: "12 mdr kr" }])) fail(`/api/screen currency codes: ${JSON.stringify(money)}`); else okl("/api/screen: \"12 mdr kr\" not read, \"1,200,000 SEK\" read");
for (const fmt of ["csv", "xlsx", "pdf"]) {
  const e = await post("/api/export", { format: fmt, assets: s.structured.assets });
  if (!e.url) { fail(`export ${fmt}: ${JSON.stringify(e)}`); continue; }
  const d = await fetch(e.url);
  const bytes = (await d.arrayBuffer()).byteLength;
  if (d.status !== 200 || bytes < 300) fail(`download ${fmt}: ${d.status} ${bytes}`); else okl(`/api/export ${fmt} -> ${e.filename} (${bytes} bytes, ${d.headers.get("content-type")})`);
}
const tpl = await fetch(BASE + "/template.csv");
if (!(await tpl.text()).startsWith("ref,name,address")) fail("template.csv"); else okl("template.csv served");
for (const p of ["/", "/privacy", "/terms", "/support", "/method", "/health"]) {
  const x = await fetch(BASE + p);
  if (x.status !== 200) fail(`${p} -> ${x.status}`);
}
okl("public pages and /health");
await client.close();
console.log(failures ? `\n${failures} check(s) failed` : "\nAll end-to-end checks passed");
process.exit(failures ? 1 : 0);
