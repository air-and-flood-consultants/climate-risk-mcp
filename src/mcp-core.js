// A small, stateless MCP server: JSON-RPC messages in, JSON-RPC replies out. One tool and, optionally, one UI
// resource (the result card). The Worker speaks Streamable HTTP (JSON responses, no SSE) through handleHttp; the
// local build (bin/climate-risk-mcp.mjs) speaks stdio through handleMessage.
// Based on the AFC AQFA/AQMA checkers' mcp-core.js; this version takes a list of assets instead of an address and
// sends the full result to the card in _meta (the model gets a compact summary in structuredContent, so a large
// portfolio doesn't flood the conversation). The tool's run() also gets the request's _meta, so it can tell a client
// that shows the card (ChatGPT sends openai/* keys) from one that only reads text (Claude Code, Codex, Cursor).
const SUPPORTED_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const UI_MIME = "text/html;profile=mcp-app";
const BASEMAP = "https://tiles.openfreemap.org";
const WEBSITE = "https://www.airandfloodconsultants.co.uk";

const ok = (id, result) => ({ jsonrpc: "2.0", id, result });
const fail = (id, code, message) => ({ jsonrpc: "2.0", id, error: { code, message } });

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, Authorization, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, Mcp-Protocol-Version",
};

export function publicOrigin(request, env) {
  const fixed = (env.PUBLIC_ORIGIN || "").trim().replace(/\/+$/, "");
  return fixed || new URL(request.url).origin;
}

// card: the UI resource, or null for a text-only server (no card, no resources).
export function createMcpServer({ app, instructions, tool, card, run }) {
  const TOOL = card
    ? {
      ...tool,
      _meta: {
        ui: { resourceUri: card.uri },
        "openai/outputTemplate": card.uri,
        "openai/toolInvocation/invoking": card.invoking,
        "openai/toolInvocation/invoked": card.invoked,
      },
    }
    : { ...tool };
  const RESOURCE = card ? { uri: card.uri, name: card.name, title: card.title, description: card.description, mimeType: UI_MIME } : null;
  // The card needs our own origin (map library, screening, downloads) and the OpenFreeMap base map. Nothing else.
  const cardMeta = (widgetDomain, origin) => {
    const meta = {
      ui: { prefersBorder: true, csp: { connectDomains: [origin, BASEMAP], resourceDomains: [origin, BASEMAP] } },
      "openai/widgetDescription": card.modelDescription,
      "openai/widgetPrefersBorder": true,
      "openai/widgetCSP": { connect_domains: [origin, BASEMAP], resource_domains: [origin, BASEMAP], redirect_domains: [origin, ...(card.redirectDomains || [])] },
      "openai/ui": { availableDisplayModes: ["inline", "fullscreen"] },
    };
    if (widgetDomain) { meta.ui.domain = widgetDomain; meta["openai/widgetDomain"] = widgetDomain; }
    return meta;
  };

  async function callTool(params, env, origin) {
    if (params?.name !== TOOL.name) return { error: { code: -32602, message: `Unknown tool: ${params?.name}` } };
    const meta = params?._meta && typeof params._meta === "object" ? params._meta : {};
    const out = await run(params?.arguments || {}, env, origin, { meta, card: !!card });
    if (out.error) {
      return { result: { content: [{ type: "text", text: out.error.message }], structuredContent: { error: out.error }, isError: true } };
    }
    return { result: { content: [{ type: "text", text: out.text }], structuredContent: out.structured, _meta: out.meta || {} } };
  }

  async function handleMessage(msg, env, origin) {
    const { id, method, params } = msg || {};
    const isNotification = id === undefined || id === null;
    if (msg?.jsonrpc !== "2.0" || typeof method !== "string") return isNotification ? null : fail(id ?? null, -32600, "Invalid Request");
    if (isNotification) return null;
    switch (method) {
      case "initialize": {
        const asked = params?.protocolVersion;
        const capabilities = card ? { tools: { listChanged: false }, resources: { listChanged: false } } : { tools: { listChanged: false } };
        return ok(id, {
          protocolVersion: SUPPORTED_VERSIONS.includes(asked) ? asked : SUPPORTED_VERSIONS[0],
          capabilities,
          serverInfo: { name: app.name, title: app.title, version: app.version, websiteUrl: app.websiteUrl || WEBSITE },
          instructions,
        });
      }
      case "ping": return ok(id, {});
      case "tools/list": return ok(id, { tools: [TOOL] });
      case "tools/call":
        try {
          const r = await callTool(params, env, origin);
          return r.error ? fail(id, r.error.code, r.error.message) : ok(id, r.result);
        } catch (e) {
          console.error("tools/call failed", e?.stack || e);
          return ok(id, { content: [{ type: "text", text: "Sorry, the screening failed unexpectedly. Please try again." }], isError: true });
        }
      case "resources/list": return ok(id, { resources: card ? [{ ...RESOURCE, _meta: cardMeta(env.WIDGET_DOMAIN, origin) }] : [] });
      case "resources/templates/list": return ok(id, { resourceTemplates: [] });
      case "resources/read":
        if (card && params?.uri === card.uri) {
          return ok(id, { contents: [{ uri: card.uri, mimeType: UI_MIME, text: card.html(origin), _meta: cardMeta(env.WIDGET_DOMAIN, origin) }] });
        }
        return fail(id, -32002, `Resource not found: ${params?.uri}`);
      case "prompts/list": return ok(id, { prompts: [] });
      default: return fail(id, -32601, `Method not found: ${method}`);
    }
  }

  async function handleHttp(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (request.method !== "POST") return new Response("Method Not Allowed", { status: 405, headers: { ...CORS, Allow: "POST, OPTIONS" } });
    let body;
    try { body = await request.json(); } catch { return Response.json(fail(null, -32700, "Parse error"), { status: 400, headers: CORS }); }
    const batch = Array.isArray(body);
    const origin = publicOrigin(request, env);
    const replies = (await Promise.all((batch ? body : [body]).map((m) => handleMessage(m, env, origin)))).filter(Boolean);
    if (!replies.length) return new Response(null, { status: 202, headers: CORS });
    return Response.json(batch ? replies : replies[0], { headers: { ...CORS, "Cache-Control": "no-store" } });
  }

  return { handleMessage, handleHttp, tool: TOOL };
}

// The Worker's /mcp handler (kept for the existing imports).
export function createMcpHandler(opts) {
  return createMcpServer(opts).handleHttp;
}
