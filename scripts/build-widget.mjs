// Turns the card (src/app.html) into a JS module so the Worker bundles it, and copies the map library into
// public/vendor (served as static assets). Runs before dev, deploy and bundle. Edit app.html, not the output.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from "node:fs";
const at = (p) => new URL(p, import.meta.url);
// The chart layouts (src/charts.js) are shared with the PDF; the card gets the same code inlined, without the export line.
const charts = readFileSync(at("../src/charts.js"), "utf8").replace(/^export \{[^}]*\};?\s*$/m, "");
if (/^\s*(import|export) /m.test(charts)) throw new Error("src/charts.js must have no imports or exports other than the final export list");
const html = readFileSync(at("../src/app.html"), "utf8").replace("/*__CHARTS__*/", () => charts);
if (html.includes("/*__CHARTS__*/")) throw new Error("charts placeholder left in app.html");
writeFileSync(at("../src/app.generated.js"), `// GENERATED from app.html by scripts/build-widget.mjs. Do not edit.\nexport default ${JSON.stringify(html)};\n`);
const MAPLIBRE_VERSION = readFileSync(at("../src/tool.js"), "utf8").match(/MAPLIBRE_VERSION = "([\d.]+)"/)[1];
const pkg = JSON.parse(readFileSync(at("../node_modules/maplibre-gl/package.json"), "utf8"));
if (pkg.version !== MAPLIBRE_VERSION) throw new Error(`node_modules has maplibre-gl ${pkg.version}, but src/tool.js expects ${MAPLIBRE_VERSION}.`);
mkdirSync(at("../public/vendor/"), { recursive: true });
for (const ext of ["js", "css"]) {
  const dest = at(`../public/vendor/maplibre-gl-${MAPLIBRE_VERSION}.${ext}`);
  if (!existsSync(dest)) copyFileSync(at(`../node_modules/maplibre-gl/dist/maplibre-gl.${ext}`), dest);
}
console.log("app.generated.js and public/vendor ready");
