#!/usr/bin/env node
// Climate Risk Screener as a local MCP server over stdio, for Claude Desktop, Claude Code, Codex, Cursor, VS Code
// and any other MCP client that can start a command. Same engine as the hosted Worker; no result card, so the tool
// returns a Markdown report and saves an interactive HTML report (the card, offline of any host) plus Excel, PDF and CSV.
//
//   npx -y github:air-and-flood-consultants/climate-risk-mcp
//   node bin/climate-risk-mcp.mjs            (from a clone, after npm install)
//
// Environment (all optional):
//   CLIMATE_RISK_TILES_DIR   folder holding grids/clim and grids/flood (the release download or your own build)
//   CLIMATE_RISK_TILES_URL   where to fetch tiles otherwise (default: the hosted Air & Flood Consultants endpoint)
//   CLIMATE_RISK_CACHE_DIR   where fetched tiles are cached (default ~/.cache/climate-risk-mcp/v2)
//   CLIMATE_RISK_OUTPUT_DIR  where the interactive report, Excel, PDF and CSV files go (default ~/climate-risk-reports)
//   CLIMATE_RISK_REPORT_ORIGIN  the Worker the interactive report loads its map library and downloads from
//                            (default: the hosted endpoint)
//   NOMINATIM_USER_AGENT     your app name and contact for OpenStreetMap address searches
//   NOMINATIM_URL            the search address of another Nominatim server (default: OpenStreetMap's public one), or off
import { createInterface } from "node:readline";
import { readFileSync } from "node:fs";

// stdout carries the protocol, so anything the engine logs goes to stderr.
for (const k of ["log", "info", "warn", "debug"]) console[k] = (...a) => process.stderr.write(a.map(String).join(" ") + "\n");

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const arg = process.argv[2];
if (arg === "--version" || arg === "-v") { process.stdout.write(pkg.version + "\n"); process.exit(0); }
if (arg === "--help" || arg === "-h") {
  process.stdout.write(readFileSync(new URL(import.meta.url), "utf8").split("\n").filter((l) => l.startsWith("//")).map((l) => l.slice(3)).join("\n") + "\n");
  process.exit(0);
}

const { configure } = await import("../src/config.js");
const { textServer } = await import("../src/tool.js");
const { nodeEnv } = await import("../src/node-env.mjs");

const env = nodeEnv(process.env);
configure(env);
const ORIGIN = "https://local.climate-risk-mcp";
const send = (obj) => process.stdout.write(JSON.stringify(obj) + "\n");

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
const pending = new Set();
rl.on("line", (line) => {
  if (!line.trim()) return;
  let msg;
  try { msg = JSON.parse(line); } catch { send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }); return; }
  const job = (async () => {
    const msgs = Array.isArray(msg) ? msg : [msg];
    const replies = (await Promise.all(msgs.map((m) => textServer.handleMessage(m, env, ORIGIN)))).filter(Boolean);
    if (replies.length) send(Array.isArray(msg) ? replies : replies[0]);
  })().catch((e) => console.error("climate-risk-mcp:", e?.stack || e));
  pending.add(job);
  job.finally(() => pending.delete(job));
});
rl.on("close", async () => { await Promise.all(pending); process.exit(0); });
