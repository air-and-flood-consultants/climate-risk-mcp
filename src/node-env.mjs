// Node stand-ins for the Worker's bindings, for the local stdio build (bin/climate-risk-mcp.mjs).
//   ASSETS.fetch  serves the hazard tiles: from a local folder when you have them (the release download, or your
//                 own build), otherwise fetched once from a hosted copy and cached on disk.
//   SAVE_FILE     writes the Excel, PDF and CSV files to a folder and returns the path.
// Never imported by the Worker.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const DEFAULT_TILES_URL = "https://afc-climate-risk.airandfloodconsultants.workers.dev";
const here = dirname(fileURLToPath(import.meta.url));

const expand = (p) => (p && p.startsWith("~") ? join(homedir(), p.slice(1)) : p);

// The folder that holds grids/clim and grids/flood, if there is one.
function localTiles(env) {
  for (const c of [env.CLIMATE_RISK_TILES_DIR, join(here, "..", "public")]) {
    const dir = expand(c);
    if (dir && existsSync(join(dir, "grids", "clim")) && existsSync(join(dir, "grids", "flood"))) return resolve(dir);
  }
  return null;
}

export function nodeEnv(env = process.env, log = (m) => process.stderr.write(m + "\n")) {
  const local = localTiles(env);
  const remote = String(env.CLIMATE_RISK_TILES_URL || DEFAULT_TILES_URL).replace(/\/+$/, "");
  const cache = resolve(expand(env.CLIMATE_RISK_CACHE_DIR || "~/.cache/climate-risk-mcp/v2"));
  const outDir = resolve(expand(env.CLIMATE_RISK_OUTPUT_DIR || "~/climate-risk-reports"));
  log(local ? `climate-risk-mcp: hazard tiles from ${local}` : `climate-risk-mcp: hazard tiles from ${remote} (cached in ${cache})`);

  async function tile(path) {               // path like grids/clim/3-12.bin
    if (!/^grids\/(clim|flood\/[rc])\/\d+-\d+\.bin$/.test(path)) return new Response("not found", { status: 404 });
    if (local) {
      try { return new Response(await readFile(join(local, path))); } catch { return new Response("not found", { status: 404 }); }
    }
    const file = join(cache, path), none = file + ".none";
    try { return new Response(await readFile(file)); } catch { /* not cached yet */ }
    if (existsSync(none)) return new Response("not found", { status: 404 });
    const r = await fetch(`${remote}/${path}`, { headers: { "User-Agent": "climate-risk-mcp (local build)" } });
    await mkdir(dirname(file), { recursive: true });
    if (r.status === 404 || /text\/html/.test(r.headers.get("content-type") || "")) {
      await writeFile(none, "");            // no tile here (open sea, or no flooding mapped): remember that too
      return new Response("not found", { status: 404 });
    }
    if (!r.ok) throw new Error(`hazard tile ${path}: HTTP ${r.status} from ${remote}`);
    const bytes = new Uint8Array(await r.arrayBuffer());
    await writeFile(file, bytes);
    return new Response(bytes);
  }

  return {
    NOMINATIM_USER_AGENT: env.NOMINATIM_USER_AGENT || "",
    // The interactive report loads the map library and its download buttons from a running Worker.
    REPORT_ORIGIN: String(env.CLIMATE_RISK_REPORT_ORIGIN || DEFAULT_TILES_URL).replace(/\/+$/, ""),
    TEXT_REPORT: env.TEXT_REPORT || "",
    ASSETS: { fetch: (req) => tile(new URL(req.url).pathname.replace(/^\/+/, "")) },
    async SAVE_FILE(filename, bytes) {
      await mkdir(outDir, { recursive: true });
      const p = join(outDir, filename.replace(/[^\w.-]+/g, "_"));
      await writeFile(p, bytes);
      return p;
    },
  };
}
