import { RUNTIME } from "./config.js";

// fetch with a timeout, a proper User-Agent and (on Cloudflare) edge caching.
// `cacheTtl` is in seconds; Node ignores the `cf` option, which is fine for tests.
export async function get(url, { timeoutMs = 15000, cacheTtl = 0, accept } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const headers = { "User-Agent": RUNTIME.userAgent };
    if (accept) headers.Accept = accept;
    const init = { headers, signal: ctrl.signal };
    if (cacheTtl) init.cf = { cacheTtl, cacheEverything: true };
    return await fetch(url, init);
  } finally {
    clearTimeout(timer);
  }
}

export async function getJson(url, opts) {
  const r = await get(url, { accept: "application/json", ...opts });
  if (!r.ok) {
    const err = new Error(`HTTP ${r.status} from ${new URL(url).host}`);
    err.status = r.status;
    throw err;
  }
  return r.json();
}

export const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
