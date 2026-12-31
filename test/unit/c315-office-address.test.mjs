// c315: a registered or head office address screens that building, not the company. Words only: no number changes.
// The card's upload box, the README's address row and METHODOLOGY section 7 say it; no returned text does.
import { readFileSync } from "node:fs";
import { screenPortfolio, METHOD } from "../../src/screen.js";
import { reportText } from "../../src/text.js";
import { unreadSums, unreadNote, readSum, moneyMarks, mixedCurrencies, mixedNote } from "../../src/sums.js";
import { ok, eq, sample } from "./check.mjs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const count = (text, part) => text.split(part).length - 1;
const EM_DASH = String.fromCharCode(0x2014);

const HINT = "Each row is screened as the one place given. To screen a company, list the places where it operates: a registered or head office address screens that building only.";
const ROW = "| `address`, `city`, `country` | one of these or coordinates | Looked up on OpenStreetMap Nominatim (25 a screening at most). To screen a company, list the places where it operates: a registered or head office address screens that building only |";

// ---- the card's functions, cut out of src/app.html and run, as c187's test does
const html = read("../../src/app.html");
const piece = (html.match(/^  var ALIASES = [^]*?^  function takeRows\([^]*?^  \}$/m) || [""])[0];
const uploadSrc = (html.match(/^  function uploadHtml\([^]*?^  \}$/m) || [""])[0];
ok(piece.length > 500 && uploadSrc.length > 500, "c315: the card's mapper, takeRows and uploadHtml were found in app.html");
const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const S = { upload: {} };
const card = new Function("S", "render", "esc", "CFG", "unreadSums", "unreadNote", "readSum", "moneyMarks", "mixedCurrencies", "mixedNote", `${piece}\n${uploadSrc}\nreturn { takeRows: takeRows, uploadHtml: uploadHtml };`)(
  S, () => {}, esc, { maxAssets: 250, maxGeocode: 25 }, unreadSums, unreadNote, readSum, moneyMarks, mixedCurrencies, mixedNote);

// ---- 1. the drop box hint, with nothing loaded
eq(HINT.length, 164, "c315: the new hint is 164 characters, as the spec counts it");
const bare = card.uploadHtml();
const drop = (bare.match(/<label class="drop"[^]*?<\/label>/) || [""])[0];
eq(count(bare, HINT), 1, "c315 card: the words are in the upload box once, before a file is loaded");
ok(drop.includes("latitude and longitude. " + HINT + " Up to 250 assets."), "c315 card: in the drop box, between what a row is and the limit");

// ---- 2. with the sample portfolio loaded
const lines = read("../../samples/sample-portfolio.csv").trim().split(/\r?\n/).map((l) => l.split(","));
S.upload = {};
card.takeRows(lines, "file.csv");
const loaded = card.uploadHtml();
ok(loaded.includes("file.csv: 12 assets"), "c315 card: the sample portfolio is loaded");
eq(count(loaded, HINT), 1, "c315 card: the words are still there once");

// ---- 3. the card was rebuilt
ok(read("../../src/app.generated.js").includes(HINT), "c315: app.generated.js holds the new hint");

// ---- 4. the README's address row
const readme = read("../../README.md");
eq(readme.split(/\r?\n/).filter((l) => l.startsWith("| `address`")), [ROW], "c315 README: the address row");

// ---- 5. METHODOLOGY: the bullet in section 7 and the reference
const doc = read("../../docs/METHODOLOGY.md");
const title = "- **An office address does not stand for a company (added December 2026, c315).**";
const before = doc.indexOf("\n- **The asset's own losses only.**");
const at = doc.indexOf("\n" + title);
const after = doc.indexOf("\n- **Heat counts people's lost time");
eq(count(doc, title), 1, "c315 METHODOLOGY: the new bullet is there once");
ok(before > 0 && before < at && at < after && !doc.slice(before + 1, at).includes("\n"), "c315 METHODOLOGY: straight after the asset's own losses, before heat");
const bullet = doc.slice(at + 1, after).trim();
for (const s of [
  "Each row is screened as the one place given, at the point found for it.",
  "a registered or head office address screens that building only, and its result can be higher or lower",
  "it does not say when an address is a registered office",
  "In a study of listed firms that own assets in Mexico (177 in its sample, with mostly energy-related assets), covering tropical cyclones and using an equity valuation model,",
  "gives no factor to apply to a result here",
]) ok(bullet.includes(s), `c315 METHODOLOGY: the bullet says "${s}"`);
const refs = doc.slice(doc.indexOf("\n## References"));
eq(count(refs, "doi:10.1038/s41467-024-48820-1"), 1, "c315 METHODOLOGY: Bressan et al. 2024 is in the References once");
const ref = refs.indexOf("\n- Bressan, G.");
ok(refs.indexOf("\n- Board of Governors") < ref && ref < refs.indexOf("\n- Brimicombe"), "c315 METHODOLOGY: between Board of Governors and Brimicombe");

// ---- 6. not in the texts returned with a result
const { env, rows, run, res } = await sample();
eq([METHOD.limits.join(" "), METHOD.var, reportText(res.full)].map((s) => s.toLowerCase().includes("registered or head office")), [false, false, false],
  "c315: the limits, the value at risk words and the text report are as they were");

// ---- 7. no figure as a percentage and no em dash in the new texts; the CHANGELOG entry
eq([HINT, ROW, bullet].filter((t) => t.includes("%") || t.includes(EM_DASH)).length, 0, "c315: no percentage and no em dash in the new texts");
const entry = (read("../../CHANGELOG.md").match(/### Documented: a registered or head office address screens that building[^]*?(?=\n### |\n## )/) || [""])[0];
ok(entry.includes("no score, damage, downtime or money figure changes") && !entry.includes(EM_DASH), "c315: the CHANGELOG entry says no figure changes");

// ---- 8. the statement itself: a row's result depends on that row only, once it is located (only the first 25 addresses of a
// screening are looked up; P01 has coordinates)
const whole = run.assets.find((a) => a.ref === "P01");
const alone = (await screenPortfolio([rows[0]], env, {})).assets;
ok(Object.keys(whole.scores).length > 0 && Object.keys(whole.risk.per).length > 0, "c315: P01 has scores and risk figures");
eq(alone.map((a) => [a.ref, a.scores, a.risk]), [["P01", whole.scores, whole.risk]], "c315: P01 alone has the scores and risk it has among all 12");
