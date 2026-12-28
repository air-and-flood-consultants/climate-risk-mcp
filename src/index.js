// Cloudflare Worker entry point.
//   POST /mcp                                  -> the MCP server (ChatGPT, Claude, Codex and other MCP clients)
//   POST /api/screen, /api/export              -> card: screen an uploaded list; make a CSV / Excel / PDF / ZIP (kept 24 h)
//   POST /api/flood-window                     -> card: the 1-in-100-year flood depths round one point (read-only, nothing kept)
//   POST /api/hazard-window                    -> card: AFC's band and its figures for the climate squares round one point (read-only, nothing kept)
//   GET  /export/<id>.<csv|xlsx|pdf|zip|html>  -> a stored download (html: the interactive report for MCP clients)
//   GET  /demo                                 -> the result card with the sample portfolio, for the website
//   GET  /vendor/*, /grids/*, /basemap/*, /template.csv -> map library, hazard grids, coast and borders for static maps, upload template (static assets)
//   GET  /.well-known/openai-apps-challenge    -> OpenAI domain verification token
//   GET  /, /privacy, /terms, /support, /method -> public pages for the listing
//   GET  /health                               -> uptime check
import { handleMcp } from "./tool.js";
import { publicOrigin } from "./mcp-core.js";
import { handleApi, serveExport } from "./api.js";
import { PAGES } from "./pages.js";
import { router } from "./pages-core.js";
import { configure } from "./config.js";
import { serveDemo } from "./demo.js";

const route = router(PAGES);

export default {
  async fetch(request, env) {
    configure(env);
    const { pathname } = new URL(request.url);
    const path = pathname.replace(/\/+$/, "") || "/";
    if (path === "/mcp") return handleMcp(request, env);
    if (path.startsWith("/api/")) return handleApi(path, request, env, publicOrigin(request, env));
    if (path === "/.well-known/openai-apps-challenge") {
      const token = (env.OPENAI_APPS_CHALLENGE || "").trim();
      return token
        ? new Response(token, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } })
        : new Response("Not configured", { status: 404 });
    }
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method Not Allowed", { status: 405 });
    if (path === "/demo") return serveDemo(request, env, publicOrigin(request, env));
    const ex = path.match(/^\/export\/([A-Za-z0-9_-]+)\.(csv|xlsx|pdf|zip|html)$/);
    if (ex) return serveExport(ex[1], ex[2], env);
    if (path === "/robots.txt") {
      return new Response("User-agent: *\nDisallow: /mcp\nDisallow: /api/\nDisallow: /export/\nDisallow: /grids/\nDisallow: /basemap/\n", { headers: { "Content-Type": "text/plain" } });
    }
    return route(path) || new Response("Not found", { status: 404 });
  },
};
