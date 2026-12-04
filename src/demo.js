// The demo on the website: the sample portfolio (samples/sample-portfolio.csv, 12 assets on six continents) screened
// live and shown in the result card as a page of its own, at /demo. Coordinates only, so no address searches.
import { screenPortfolio, buildResult } from "./screen.js";
import { reportPage } from "./tool.js";
import { APP } from "./config.js";

export const SAMPLE_ASSETS = [
  {"ref": "P01", "name": "Canary Wharf office", "city": "London", "country": "United Kingdom", "latitude": 51.5049, "longitude": -0.0195, "type": "Office", "value": 85000000, "revenue": 4500000},
  {"ref": "P02", "name": "Rotterdam port warehouse", "city": "Rotterdam", "country": "Netherlands", "latitude": 51.952, "longitude": 4.045, "type": "Warehouse", "value": 22000000, "revenue": 1400000},
  {"ref": "P03", "name": "Miami data centre", "city": "Miami", "country": "United States", "latitude": 25.7617, "longitude": -80.1918, "type": "Data centre", "value": 60000000, "revenue": 12000000},
  {"ref": "P04", "name": "Houston chemical plant", "city": "Houston", "country": "United States", "latitude": 29.7355, "longitude": -95.27, "type": "Industrial", "value": 140000000, "revenue": 90000000},
  {"ref": "P05", "name": "Phoenix logistics hub", "city": "Phoenix", "country": "United States", "latitude": 33.4373, "longitude": -112.0078, "type": "Warehouse", "value": 18000000, "revenue": 1100000},
  {"ref": "P06", "name": "Mumbai office", "city": "Mumbai", "country": "India", "latitude": 19.0596, "longitude": 72.8656, "type": "Office", "value": 30000000, "revenue": 2400000},
  {"ref": "P07", "name": "Dhaka garment factory", "city": "Dhaka", "country": "Bangladesh", "latitude": 23.7639, "longitude": 90.4011, "type": "Industrial", "value": 9000000, "revenue": 15000000},
  {"ref": "P08", "name": "Manila office", "city": "Manila", "country": "Philippines", "latitude": 14.5547, "longitude": 121.0244, "type": "Office", "value": 15000000, "revenue": 1200000},
  {"ref": "P09", "name": "Lagos office", "city": "Lagos", "country": "Nigeria", "latitude": 6.4281, "longitude": 3.4219, "type": "Office", "value": 12000000, "revenue": 1000000},
  {"ref": "P10", "name": "Sydney office", "city": "Sydney", "country": "Australia", "latitude": -33.8615, "longitude": 151.201, "type": "Office", "value": 70000000, "revenue": 3800000},
  {"ref": "P11", "name": "Santa Rosa winery", "city": "Santa Rosa", "country": "United States", "latitude": 38.474, "longitude": -122.73, "type": "Agricultural", "value": 8000000, "revenue": 6000000},
  {"ref": "P12", "name": "Jakarta warehouse", "city": "Jakarta", "country": "Indonesia", "latitude": -6.105, "longitude": 106.88, "type": "Warehouse", "value": 11000000, "revenue": 900000},
];

// Cached at the edge for an hour, keyed on the version, so a visit costs one screening an hour at most.
export async function serveDemo(request, env, origin) {
  const cache = typeof caches !== "undefined" ? caches.default : null;
  const key = new Request(`${origin}/demo?v=${APP.version}`);
  const hit = cache && (await cache.match(key));
  if (hit) return hit;
  const run = await screenPortfolio(SAMPLE_ASSETS, env, { origin });
  if (run.error) return new Response("The demo could not be built just now.", { status: 503 });
  const full = buildResult(run, new Date().toISOString().slice(0, 10)).full;
  const html = reportPage(full, origin, { title: "Climate risk screening demo: 12 sample assets" });
  const res = new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=3600", "X-Robots-Tag": "noindex" } });
  if (cache) await cache.put(key, res.clone());
  return res;
}
