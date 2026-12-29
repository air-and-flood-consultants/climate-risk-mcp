// c272, Step 0: what main's rules do on the recorded answers, printed. The build stopped here (see the item's build
// notes); the tests of the spec's test plan replace this file when it goes on.
import { readFileSync } from "node:fs";
import { locateAll, NOMINATIM } from "../../src/geocode.js";

const fixture = (f) => JSON.parse(readFileSync(new URL(`../fixtures/${f}`, import.meta.url), "utf8"));
const answers = { ...fixture("nominatim-c230.json"), ...fixture("nominatim-c231.json"), ...fixture("nominatim-c272.json") };
const R = (city, country, address, postcode) => ({ city, country, address, postcode });
const rows = [
  // the M and S rows of the spec that no line of the Step 0 table holds
  ["M9/M13 Kansas City", R("Kansas City", "US")],
  ["M10 Chelsea", R("Chelsea", "US")],
  ["M11 Astoria", R("Astoria", "US")],
  ["M15 Boston", R("Boston", "US")],
  ["S1", R("Newport", "US", "41099", "41099")],
  ["S2", R("Portland", "US", "97223", "97223")],
  ["S3", R("Portland", "US", "Southwest Washington Square Road")],
  ["S4", R("Portland", "US", "100 Main Street")],
  ["S7", R(undefined, "US", "100 Main Street, Portland")],
  ["S8", R(undefined, undefined, "90210", "90210")],
  ["S9", R(undefined, "UK", "London")],
  ["S10", R("Venice", undefined, "Walgrove Avenue")],
  ["S12", R(undefined, "US", "100 Main Street, Kansas City")],
  // the P rows
  ["P1 Boston", R("Boston", "US")],
  ["P2 Killarney", R("Killarney", "Ireland")],
  ["P3", R("Newport, NE", "US")],
  ["P5", R("Buckhead", "US")],
  ["P6", R("Parramatta", "Australia")],
  ["P7", R("Harlem", "US")],
  ["P8", R("Brooklyn", "US")],
  ["P9a", R("Minato", "Japan")],
  ["P9b", R("Canary Wharf", "UK")],
  ["P10a", R("Kent", "UK")],
  ["P10b", R("Heathrow", "UK")],
  ["P11", R("Tokyo", "Japan", "Meiji-dori")],
  ["P12a", R("London", "UK")],
  ["P12b", R("Valencia", "Spain")],
  ["P13", R("Washington", "US", "Dulles Airport")],
  ["P14", R("München", "Germany")],
  ["P15", R("Boston", "US", "200 Washington Street")],
  ["P16", R("Richmond", "UK", "George Street")],
  ["P17", R("Toluca", "Mexico")],
  ["P22", R("Guadalajara", "Mexico")],
];
const realFetch = globalThis.fetch, gap = NOMINATIM.gapMs, out = [];
process.on("exit", () => console.log(out.join(" ## ")));
try {
  NOMINATIM.gapMs = 0;
  for (const [label, row] of rows) {
    const asked = [];
    globalThis.fetch = async (url) => {
      const u = new URL(String(url));
      const key = `${u.searchParams.get("q")}|${u.searchParams.get("countrycodes") || ""}`;
      asked.push(key);
      return new Response(JSON.stringify(answers[key] || []), { headers: { "content-type": "application/json" } });
    };
    const a = Object.fromEntries(Object.entries(row).filter(([, v]) => v !== undefined));
    await locateAll([a]);
    out.push(`${label} => ${a.location ? `${a.location.latitude}, ${a.location.longitude}, "${a.location.precision}", ${String(a.location.found_as).split(",").slice(0, 3).join(",")}` : `not located: ${a.problem}`} [${asked.join(" ; ")}]`);
  }
} finally {
  globalThis.fetch = realFetch;
  NOMINATIM.gapMs = gap;
}
