// wrangler.jsonc is your own deployment's config (Worker name, KV namespace, variables) and is not in git.
// On a fresh clone this copies wrangler.example.jsonc to wrangler.jsonc, so `npm run dev` works straight away.
import { existsSync, copyFileSync } from "node:fs";
const cfg = new URL("../wrangler.jsonc", import.meta.url), example = new URL("../wrangler.example.jsonc", import.meta.url);
if (!existsSync(cfg)) {
  copyFileSync(example, cfg);
  console.log("Created wrangler.jsonc from wrangler.example.jsonc. Edit it (Worker name, KV namespace for downloads) before you deploy.");
}
