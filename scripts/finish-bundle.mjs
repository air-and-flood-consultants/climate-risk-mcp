// Runs after `wrangler deploy --dry-run --outdir dist` (npm run bundle).
// Renames the bundle to dist/worker.js, drops the source map, and adds
// `// @ts-nocheck` so the Cloudflare dashboard editor doesn't show TypeScript
// type warnings for this plain-JavaScript file. Those warnings never affect how
// the Worker runs.
import { readFileSync, writeFileSync, rmSync, existsSync } from "node:fs";
const dir = new URL("../dist/", import.meta.url);
const src = new URL("index.js", dir);
if (!existsSync(src)) throw new Error("dist/index.js not found - run the wrangler dry-run first");
let code = readFileSync(src, "utf8").replace(/\n?\/\/# sourceMappingURL=index\.js\.map\s*$/, "\n");
writeFileSync(new URL("worker.js", dir), `// @ts-nocheck\n${code}`);
for (const f of ["index.js", "index.js.map", "README.md"]) rmSync(new URL(f, dir), { force: true });
console.log("dist/worker.js ready");
