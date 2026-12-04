// The local stdio build, driven by the official MCP client SDK as Claude Desktop, Claude Code or Codex would drive it.
//   node test/stdio.mjs
// Uses the tiles in public/grids if they are there (the full set, or `npm run tiles:test`), otherwise fetches them
// from the hosted endpoint into a temporary cache. No address searches.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { mkdtempSync, existsSync, statSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

let failures = 0;
const fail = (m) => { failures++; console.log("FAIL", m); };
const okl = (m) => console.log("ok  ", m);

const tmp = mkdtempSync(join(tmpdir(), "climate-risk-mcp-test-"));
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [fileURLToPath(new URL("../bin/climate-risk-mcp.mjs", import.meta.url))],
  env: { ...process.env, CLIMATE_RISK_OUTPUT_DIR: join(tmp, "out"), CLIMATE_RISK_CACHE_DIR: join(tmp, "cache") },
  stderr: "pipe",
});
const client = new Client({ name: "afc-stdio-test", version: "1.0.0" });
await client.connect(transport);

const v = client.getServerVersion();
const { tools } = await client.listTools();
if (tools.length !== 1 || tools[0].name !== "screen_climate_risk" || tools[0]._meta) fail(`tools ${JSON.stringify(tools.map((t) => t.name))}`);
else okl(`stdio: ${v?.name} ${v?.version}, tool ${tools[0].name} (no card)`);

const none = await client.callTool({ name: "screen_climate_risk", arguments: {} });
if (!/latitude/.test(none.content[0].text) || /card/.test(none.content[0].text)) fail(`no assets: ${none.content[0].text.slice(0, 120)}`); else okl("no assets -> told how to pass them");

const t0 = Date.now();
const r = await client.callTool({ name: "screen_climate_risk", arguments: { assets: [
  { name: "Canary Wharf office", latitude: 51.5049, longitude: -0.0195, type: "office", value: 85e6, revenue: 4.5e6 },
  { name: "Phoenix logistics hub", latitude: 33.4373, longitude: -112.0078, type: "warehouse", value: 18e6 },
  { name: "Rotterdam port warehouse", latitude: 51.952, longitude: 4.045, type: "warehouse", value: 22e6 },
] } });
const md = r.content?.[0]?.text || "";
if (!/^Screened 3 assets/.test(md) || !md.includes("## Hazard scores") || !md.includes("| Phoenix logistics hub |")) fail(`report: ${md.slice(0, 200)}`);
else okl(`report: ${md.length} chars, ${md.split("\n").length} lines in ${Date.now() - t0} ms`);
const saved = [...md.matchAll(/^- [^:]+: (\/.+\.(html|xlsx|pdf|csv))$/gm)].map((m) => m[1]);
if (saved.length !== 4) fail(`files listed: ${saved.length}`);
for (const p of saved) if (!existsSync(p) || statSync(p).size < 300) fail(`file missing or empty: ${p}`);
const page = saved.find((p) => p.endsWith(".html"));
if (page && !readFileSync(page, "utf8").includes("\"origin\":\"https://afc-climate-risk.airandfloodconsultants.workers.dev\"")) fail("interactive report should load the map library from the hosted endpoint");
if (saved.length === 4 && !failures) okl(`files saved: ${saved.map((p) => p.split("/").pop()).join(", ")}`);

await client.close();
rmSync(tmp, { recursive: true, force: true });
console.log(failures ? `\n${failures} stdio check(s) failed` : "\nAll stdio checks passed");
process.exit(failures ? 1 : 0);
