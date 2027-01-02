import { RUNTIME, SITE } from "./config.js";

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

// On Cloudflare the clock in a timer's callback reads the time the timer was due, which can be well behind the real time.
// An answer from outside the code sets it right. This looks up a key that is never stored: no request is made.
// Cloudflare promises working cache operations only on a custom domain, so on a workers.dev address the look may do
// nothing. The clock then stays as it was (c344): after a search that failed with no status or was dropped, the gap before
// the next one holds only where the timer that led there ran less than about 8 seconds late. Answered searches do not
// depend on this.
export async function outsideClock() {
  try { await globalThis.caches?.default?.match(`${SITE}/address-clock`); } catch { /* the clock stays as it was */ }
}
