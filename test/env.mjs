// A stand-in for the Worker's bindings, for tests run in Node: ASSETS serves files from public/ (or .dev-public),
// EXPORTS is an in-memory KV.
import { readFile } from "node:fs/promises";
export function fakeEnv(dir = new URL("../public/", import.meta.url)) {
  const kv = new Map();
  return {
    ASSETS: {
      async fetch(req) {
        const p = new URL(req.url).pathname.replace(/^\/+/, "");
        try { return new Response(await readFile(new URL(p, dir)), { headers: { "content-type": "application/octet-stream" } }); }
        catch { return new Response("not found", { status: 404 }); }
      },
    },
    EXPORTS: {
      async put(k, v, o) { kv.set(k, { v, m: o?.metadata }); },
      async getWithMetadata(k) { const x = kv.get(k); return x ? { value: x.v, metadata: x.m } : { value: null, metadata: null }; },
    },
  };
}
