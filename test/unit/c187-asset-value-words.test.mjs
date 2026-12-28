// c187: the places where a user gives the asset value say what the figure should hold. Words only: no number changes.
// What every new text claims first is that one damage share is applied to the whole value given (check 8).
import { readFileSync } from "node:fs";
import { mapHeaders, ALIASES } from "../../src/input.js";
import { riskOf, summarise } from "../../src/screen.js";
import { noAssetsText } from "../../src/text.js";
import { PAGES } from "../../src/pages.js";
import { unreadSums, unreadNote, readSum, moneyMarks, mixedCurrencies, mixedNote } from "../../src/sums.js";
import { ok, eq, sample } from "./check.mjs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const count = (text, part) => text.split(part).length - 1;
const flat = (text) => text.replace(/\s+/g, " ");
const EM_DASH = String.fromCharCode(0x2014);

const HINT = "Money damage is a share of the whole value you give: a building-only value leaves out equipment and contents, and a value that includes land counts damage to the land too. The closest match to the flood and wind curves is buildings with their equipment and contents, without land. Use the same kind of value for every asset.";
const CHAT = "The damage share is applied to the whole `value`: ask what it covers if that is not clear (buildings, equipment and contents, land), pass it as given, and use one kind of value for all assets.";
const SUPPORT = `<p><strong>What should the value include?</strong><br>
Money damage is a share of the whole value you give. The closest match to the flood and wind curves is buildings with their equipment and contents, without land. If you hold another kind of value, such as a market value, you can use it: just read the result with that in mind, and use the same kind for every asset.</p>`;
const ROW = "| `value` | no | Asset value in any currency, for damage in money and the share of value at risk. The damage share is applied to the whole figure: a building-only value leaves out equipment and contents, and a value that includes land counts damage to the land too. The closest match to the flood and wind curves is buildings with their equipment and contents, without land. Use the same kind of value for every asset (METHODOLOGY section 5) |";

// ---- the card's functions, cut out of src/app.html and run, as c157's test does
const html = read("../../src/app.html");
const piece = (html.match(/^  var ALIASES = [^]*?^  function takeRows\([^]*?^  \}$/m) || [""])[0];
const uploadSrc = (html.match(/^  function uploadHtml\([^]*?^  \}$/m) || [""])[0];
ok(piece.length > 500 && uploadSrc.length > 500, "c187: the card's mapper, takeRows and uploadHtml were found in app.html");
const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const S = { upload: {} };
const card = new Function("S", "render", "esc", "CFG", "unreadSums", "unreadNote", "readSum", "moneyMarks", "mixedCurrencies", "mixedNote", `${piece}\n${uploadSrc}\nreturn { mapHeaders: mapHeaders, takeRows: takeRows, uploadHtml: uploadHtml };`)(
  S, () => {}, esc, { maxAssets: 250, maxGeocode: 25 }, unreadSums, unreadNote, readSum, moneyMarks, mixedCurrencies, mixedNote);
const load = (header, rows) => { S.upload = {}; card.takeRows([header, ...rows], "file.csv"); return card.uploadHtml(); };

// ---- 1. the upload hint, with the sample portfolio
const lines = read("../../samples/sample-portfolio.csv").trim().split(/\r?\n/).map((l) => l.split(","));
const plain = load(lines[0], lines.slice(1));
const hintPara = (plain.match(/<p class="hint" style="margin-top:8px">[^]*?<\/p>/) || [""])[0];
eq(count(plain, HINT), 1, "c187 card: the words are in the upload box once");
ok(hintPara.includes("turn damage and downtime into money. " + HINT) && plain.indexOf(HINT) < plain.indexOf("<details"), "c187 card: in the hint above the paste box");
ok(!plain.includes("building sum insured"), "c187 card: the sample portfolio still gets no building sum insured line");

// ---- 2. with a BuildingTIV file, both these words and c157's line
const oed = load(["LocName", "Latitude", "Longitude", "BuildingTIV"], [["A", "1", "2", "1000000"]]);
eq([count(oed, HINT), count(oed, "Value is the building sum insured (BuildingTIV). OtherTIV, ContentsTIV and BITIV are not used, so money figures leave out contents and business interruption.")], [1, 1], "c187 card: the hint and c157's line, each once");

// ---- 3. the card was rebuilt
ok(read("../../src/app.generated.js").includes(HINT), "c187: app.generated.js holds the new hint");

// ---- 4. the text for a chat client with no assets
for (const hasCard of [false, true]) eq(count(noAssetsText({ card: hasCard }), "and `ref`. " + CHAT), 1, `c187 text: said once, card ${hasCard}`);

// ---- 5. the support page: a question of its own
eq(count(PAGES.support, "What should the value include?"), 1, "c187 support page: the question is asked once");
eq(count(PAGES.support, SUPPORT), 1, "c187 support page: with its answer, in a paragraph of its own");

// ---- 6. README and METHODOLOGY
const readme = read("../../README.md");
eq(readme.split(/\r?\n/).filter((l) => l.startsWith("| `value` |")), [ROW], "c187 README: the value row");
const doc = read("../../docs/METHODOLOGY.md");
const from = doc.indexOf("\n- **40% of the value is never damaged by a flood.**");
const whole = doc.indexOf("\n- **The value is used whole, as given.**");
const to = doc.indexOf("\n- **One curve for each use and continent.**");
ok(from > 0 && from < whole && whole < to, "c187 METHODOLOGY: the new bullet follows the 40% one and comes before one curve for each use");
const bullet = doc.slice(whole, to);
for (const s of ["all include inventory (pp. 11, 18 and 24", "not for one plant (p. 24)", "The percentages for a single asset do not depend on it", "it may count land"]) {
  ok(flat(bullet).includes(s), `c187 METHODOLOGY: the bullet says "${s}"`);
}
eq(count(doc.slice(doc.indexOf("\n## References")), "10.5194/essd-12-817-2020"), 1, "c187 METHODOLOGY: Eberenz et al. 2020 is in the References once");
ok(!flat(doc).includes("curve by curve, whether each national curve"), "c187 METHODOLOGY: the round 0 sentence is nowhere");

// ---- 7. no em dash in the new texts
const changelog = read("../../CHANGELOG.md");
const entry = (changelog.match(/### Documented: what the asset value should include \(c187\)[^]*?(?=\n### )/) || [""])[0];
ok(entry.includes("No number changes."), "c187: the CHANGELOG entry is there");
eq([HINT, CHAT, SUPPORT, ROW, bullet, entry].filter((t) => t.includes(EM_DASH)).length, 0, "c187: no em dash in the new texts");

// ---- 8. the statement itself: the share does not depend on the value, the money is that share of all of it
const { run } = await sample();
const p12 = run.assets.find((a) => a.ref === "P12");
const at = (value) => { const a = { ...p12, value, revenue: null }; return { ...a, risk: riskOf(a) }; };
const one = at(11000000), two = at(22000000);
const views = Object.keys(one.risk.per);
ok(one.risk.per.today.eal > 0, "c187: P12 has damage today");
eq(views.map((v) => two.risk.per[v].ead_pct), views.map((v) => one.risk.per[v].ead_pct), "c187: the damage share is the same for twice the value, in every view");
eq(views.map((v) => two.risk.per[v].eal), views.map((v) => 2 * one.risk.per[v].eal), "c187: and the damage in money is twice as much");

// across two assets, one with damage and one with none, the portfolio's percentages do depend on the values given
const spare = { ...p12, value: 22000000, revenue: null };
const none = { ...spare, risk: riskOf({ ...spare, scores: {} }) };
const big = summarise([one, none]), small = summarise([at(8000000), none]);
const near = (a, b) => Math.abs(a - b) < 1e-9;
const share = one.risk.per.today.ead_pct;
ok(near(big.by_horizon.today.ead_pct_of_value, share * 11 / 33) && near(small.by_horizon.today.ead_pct_of_value, share * 8 / 30),
  "c187: the portfolio's damage share is weighted by the values given");
ok(Object.keys(big.pv).every((k) => small.pv[k].pct_2050 < big.pv[k].pct_2050), "c187: so are its present values as a share of value");
eq(at(8000000).risk.per.today.ead_pct, share, "c187: while the first asset's own share stays the same");

// ---- 9. the ten column names are still read as the value, in both copies
const TEN = ["value", "asset value", "gav", "market value", "valuation", "replacement value", "replacement cost", "tiv", "insured value", "book value"];
eq(ALIASES.value, TEN, "c187: the value's column names are unchanged");
for (const n of TEN) eq([mapHeaders(["name", n]).value, card.mapHeaders(["name", n]).value], [1, 1], `c187: "${n}" is read as the value`);
