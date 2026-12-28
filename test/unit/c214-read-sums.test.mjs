// c214: a value or revenue given as text is read only when the whole text is one sum; any other text gives no value, never
// a wrong one, and the text answers and the upload box say how many figures were not read. Spec: Climate/specs/c214 (Test
// plan 1 to 13) with the orchestrator's conditions of 24 December 2026. The texts and wants are written out, not built from
// the reader.
import { readFileSync } from "node:fs";
import { cleanAssets } from "../../src/input.js";
import { unreadSums, unreadNote, readSum, moneyMarks, mixedCurrencies, mixedNote } from "../../src/sums.js";
import { reportText } from "../../src/text.js";
import { screenPortfolio, buildResult } from "../../src/screen.js";
import cardHtml from "../../src/app.generated.js";
import { fakeEnv } from "../env.mjs";
import { ok, eq, sample } from "./check.mjs";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const one = (a) => cleanAssets([{ name: "A", ...a }]).assets[0];

// ---------------- 1: the table, for value and again for revenue
const M = 1200000;
// (a) read right on main before c214: stays
const STAYS = [
  ["12000000", 12000000], [12000000, 12000000],
  ...["1,200,000", "£1,200,000", "USD 1,200,000", "1 200 000", "1'200'000",
    "1\u00a0200\u00a0000", "1\u202f200\u202f000", "1\u2019200\u2019000", "12,00,000", "1200000 EUR", "US$1,200,000", "€ 1 200 000", "$1,200,000 USD", "R 1 200 000",
    "usd 1200000", "1200000 Eur", "US $1,200,000", "$US 1,200,000", "1200000 FCFA", "1200000 F CFA", "1200000 euros", "Euro 1,200,000", "1200000 pounds",
    "1_200_000", "~1200000", "approx 1200000", "£1,200,000 approx", "+1200000", "1200000.", "Rp 1,200,000", "1,200,000 TL"].map((t) => [t, M]),
  ["1,200,000.50", 1200000.5],
  ...["£85,000 pa", "£85,000pa", "£85,000 per annum", "£85,000 per year", "85,000 GBP a year", "£85,000/year"].map((t) => [t, 85000]),
  ["-5", null], ["-£5", null], ["£-5", null], [-5, null], [".5", 0.5],   // a negative sum is no figure since c216
  ["850.000", 850], ["1.200", 1.2],                                  // a point is always the decimal point
  ["0", null], ["", null], ["n/a", null], ["-", null], [0, null],
];
// (b) misread or not read on main, and one meaning: read right
const NOW_RIGHT = [
  ["1.2e+07", 12000000], ["1.2E7", 12000000], ["1.2e7", 12000000], ["1.2e-07", 0.00000012], [1.2e+21, 1.2e+21], ["1e+05", 100000],
  ["£1.2e+07", 12000000], ["1.2e+07 USD", 12000000], ["-1.2e+07", null], ["Rs. 1,200,000", M], ["c. 1200000", M], ["£85,000 p.a.", 85000], ["\u22125", null],
];
// (c) more than one meaning, or needs a guess: no value
const NO_VALUE = [
  "1.200.000", "1.200.000,00", "1200000,00", "1 200 000,50", "1.200,50", "12,5", "1,2E+07", "1200,000", "1, 200, 000", "1.2m", "$2.5m", "12 million", "1.2bn",
  "1.2 MIO", "$1.2 BIL", "1.2 TRN", "12 LAC", "12 lac", "5 CRS", "2 MDS", "TEUR 1200", "1200 TEUR", "MEUR 1.2", "12 tusen", "£1,200 pcm", "£1,200 per month",
  "(1,200)", "£1,200,000*", "1200000 m2", "1200 SQM", "20%", "20 PCT", "1,200,000 (2023)", "1e", "e7", "1e400",
  "£1,200 per mth", "£1,200 per day", "10 Tkr", "12 mkr", "$250 psf",
].map((t) => [t, null]);
for (const [cls, rows] of [["a", STAYS], ["b", NOW_RIGHT], ["c", NO_VALUE]]) {
  for (const field of ["value", "revenue"]) {
    const wrong = rows.filter(([t, want]) => one({ [field]: t })[field] !== want).map(([t, want]) => [t, one({ [field]: t })[field], want]);
    eq(wrong, [], `c214 table, class (${cls}), ${field}: [text, read, want] for the rows that differ`);
  }
}

// ---------------- 2: a number stays that number
eq([12000000, 1.2e+21, -5, 0.5, 0, NaN, Infinity].map((n) => one({ value: n }).value), [12000000, 1.2e+21, null, 0.5, null, null, null],
  "c214: a JSON number above zero stays that number; a negative one (c216), zero and a number that is not finite give no value");

// ---------------- 3: the sample's values as R and Apache POI write them
const sampleLines = read("samples/sample-portfolio.csv").trim().split(/\r?\n/).map((l) => l.split(","));
const V = sampleLines[0].indexOf("value");
const TRUE_VALUES = sampleLines.slice(1).map((r) => Number(r[V]));
const AS_R = ["8.5e+07", "2.2e+07", "6e+07", "1.4e+08", "1.8e+07", "3e+07", "9e+06", "1.5e+07", "1.2e+07", "7e+07", "8e+06", "1.1e+07"];
const AS_POI = ["8.5E7", "2.2E7", "6.0E7", "1.4E8", "1.8E7", "3.0E7", "9000000.0", "1.5E7", "1.2E7", "7.0E7", "8000000.0", "1.1E7"];
for (const [name, texts] of [["R", AS_R], ["POI", AS_POI]]) {
  const got = texts.map((t) => one({ value: t }).value);
  eq(got, TRUE_VALUES, `c214: the 12 sample values as ${name} writes real numbers`);
  eq(got.reduce((s, v) => s + v, 0), 480000000, `c214: and their sum (${name})`);
}

// ---------------- 4: the sample and the template read as before
for (const path of ["samples/sample-portfolio.csv", "public/template.csv"]) {
  const [head, ...rows] = read(path).trim().split(/\r?\n/).map((l) => l.split(","));
  const texts = rows.flatMap((r) => ["value", "revenue"].map((f) => r[head.indexOf(f)])).filter(Boolean);
  ok(texts.length >= 5 && texts.every((t) => one({ value: t }).value === Number(t)), `c214: every value and revenue of ${path} reads as Number(text) (${texts.length})`);
}

// ---------------- 5: the worked example, screened
const { rows: sampleRows, res: sampleRes } = await sample();
const screen = async (list) => buildResult(await screenPortfolio(list, fakeEnv(), {}), "2026-12-03");
const P04 = sampleRows.find((r) => r.ref === "P04");
const [asText, asNumbers] = [await screen([{ ...P04, value: "1.4e+08", revenue: "9e+07" }]), await screen([{ ...P04, value: 140000000, revenue: 90000000 }])];
eq(asText.full.assets[0].risk, asNumbers.full.assets[0].risk, "c214: P04 with 1.4e+08 and 9e+07 has the same risk as with 140000000 and 90000000");
eq([asText.full.assets[0].value, asText.full.assets[0].revenue], [140000000, 90000000], "c214: and the same value and revenue");
ok(asText.full.assets[0].risk.per.today.annual_loss > 0, "c214: and that annual loss is a sum above zero");

// ---------------- 6: long texts are not put to the pattern
eq([one({ value: "1".repeat(60) }).value, one({ value: "1".repeat(61) }).value, one({ value: "1" + ",000".repeat(100000) }).value],
  [Number("1".repeat(60)), null, null], "c214: a text of 60 characters is read, one of 61 and one of 100,000 groups are not");

// ---------------- 7: every refused triple
const REFUSED = ["MIO", "MLN", "MIL", "MLD", "MRD", "MLR", "MLJ", "MIA", "BIO", "BIL", "BLN", "TRN", "TSD", "THS", "TYS", "TIS", "TON", "LAC", "LKH", "CRS",
  "MDS", "PCT", "SQM", "SQF", "PCM", "PCW", "PER", "MTH", "QTR", "DAY", "PSF", "PSM", "TKR", "MKR", "KKR", "MNS", "BNS"];
eq(REFUSED.flatMap((c) => [c, c.toLowerCase()]).flatMap((c) => [`${c} 1200`, `1200 ${c}`]).filter((t) => one({ value: t }).value !== null), [],
  "c214: no refused triple is taken as a currency code, before or after the sum, in capitals or small letters");

// ---------------- 8: the line, when a whole column is unread
const THREE = '3 money figures could not be read and are left out. The first is "1.2m". Write each in full and above zero, like 12000000 or 1,200,000.50, and give revenue for a full year.';
const none = await screen(sampleRows.slice(0, 3).map((r) => ({ ...r, value: "1.2m", revenue: "" })));
const noneMd = reportText(none.full);
eq([none.full.unread, none.full.summary.located], [{ count: 3, first: "1.2m" }, 3], "c214: three located assets, three values not read");
ok(noneMd.includes(`## Portfolio by scenario and horizon`) && noneMd.indexOf(THREE) > noneMd.indexOf("## Portfolio by scenario and horizon") && noneMd.includes(`${THREE}\n\n| View |`),
  "c214: the report has the line above the portfolio table, with an empty line between");
ok(!/Annual loss incl\. disruption|Expected annual damage|Value at High or above/.test(noneMd.split("\n").find((l) => l.startsWith("| View |"))), "c214: and no money column");
eq(none.text.split("\n")[1], THREE, "c214: the short summary has it as its second line");

// ---------------- 9: a revenue unread beside a value that is read
const SINGLE = '1 money figure could not be read and is left out: "2.5m". Write it in full and above zero, like 12000000 or 1,200,000.50, and give revenue for a full year.';
const part = await screen(sampleRows.slice(0, 3).map((r, i) => (i ? r : { ...r, revenue: "2.5m" })));
eq([part.full.unread, part.full.assets[0].value, part.full.assets[0].revenue], [{ count: 1, first: "2.5m" }, 85000000, null], "c214: one revenue not read, its value read");
ok(reportText(part.full).includes(`${SINGLE}\n\n| View |`), "c214: the report has the singular wording");
eq(part.text.split("\n")[1], SINGLE, "c214: and so has the short summary");

// ---------------- 10: no line when nothing is unread
ok(!("unread" in sampleRes.full) && !/money figures? could not be read/.test(reportText(sampleRes.full) + sampleRes.text), "c214: the sample's result has no key unread and no line");
eq(cleanAssets([{ name: "A", value: "0", revenue: "" }, { name: "B", value: "n/a", revenue: "TBC" }, { name: "C", value: 0 }]).unread, null,
  "c214: 0, blank, n/a and TBC are not counted");
eq(cleanAssets([{ name: "A", value: "5" }, { value: "1.2m" }]), { assets: [one({ value: 5 })], dropped: 1, unread: null },
  "c214: a row skipped for having no name, address or coordinates is not counted");
const long = cleanAssets([{ name: "A", value: `12\u0001\nm ${"x".repeat(50)}` }]).unread.first;
eq([long, long.length], [`12 m ${"x".repeat(25)}`, 30], "c214: the text quoted is cut to 30 characters and holds no control character");

// ---------------- 11: the card holds the reader as it is in src/sums.js, so a stale build fails
const sumsText = read("src/sums.js").replace(/^export \{[^}]*\};?\s*$/m, "");
ok(/function readSum/.test(sumsText) && !/^export /m.test(sumsText) && cardHtml.includes(sumsText) && !cardHtml.includes("/*__SUMS__*/"),
  "c214: src/app.generated.js holds src/sums.js without its export line (run build:widget)");

// ---------------- 12 and 13: the upload box. takeRows and uploadHtml are cut out of src/app.html.
const app = read("src/app.html");
const fnSrc = (name) => (app.match(new RegExp(`^  function ${name}\\(.*\\}$`, "m")) || app.match(new RegExp(`^  function ${name}\\([^]*?^  \\}$`, "m")) || [""])[0];
const cardSrc = [app.match(/^  var ALIASES = \{[^]*?^  \};$/m)?.[0], ...["esc", "normH", "mapHeaders", "takeRows", "uploadHtml"].map(fnSrc)];
ok(cardSrc.every((s) => s && s.length > 40), "c214 card: the functions under test were found in app.html");
const S = { upload: {} };
const card = new Function("S", "CFG", "render", "unreadSums", "unreadNote", "readSum", "moneyMarks", "mixedCurrencies", "mixedNote", `${cardSrc.join("\n")}\nreturn { takeRows: takeRows, uploadHtml: uploadHtml };`)(
  S, { maxAssets: 250, maxGeocode: 25 }, () => {}, unreadSums, unreadNote, readSum, moneyMarks, mixedCurrencies, mixedNote);
const box = (rows) => { card.takeRows(rows, "list.csv"); return card.uploadHtml().match(/<p class="hint">[^<]*money figure[^<]*<\/p>/g) || []; };
const HEAD = ["name", "latitude", "longitude", "value", "revenue"];
const row = (name, value, revenue = "") => [name, name ? "51.5" : "", name ? "-0.1" : "", value, revenue];
const worked = [HEAD, row("A", "1.2m"), row("B", "12,5"), row("C", "1.2e+07", "$2.5m"), row("D", "0"), row("E", ""), row("F", "n/a"), row("", "9m")];
eq(box(worked), [`<p class="hint">${THREE.replace(/"/g, "&quot;")}</p>`], "c214 card: the worked example's line, and no other");
eq(cleanAssets(S.upload.rows).unread, { count: 3, first: "1.2m" }, "c214 card: the server counts the same rows the box does");
eq(box(sampleLines), [], "c214 card: no line for the sample");
eq(box([["name", "latitude", "longitude"], ["A", "51.5", "-0.1"]]), [], "c214 card: no line for a file with no value column");
const tagged = box([HEAD, row("A", "<b>1</b>")]);
ok(tagged.length === 1 && tagged[0].includes("&quot;&lt;b&gt;1&lt;/b&gt;&quot;") && !card.uploadHtml().includes("<b>1</b>"), `c214 card: a text with a tag in it is shown escaped: ${tagged}`);
const many = (bad) => [HEAD, ...Array.from({ length: 251 }, (_, i) => row(`A${i + 1}`, i + 1 === bad ? "1.2m" : "5"))];
eq([box(many(251)).length, box(many(250)).length], [0, 1], "c214 card: a figure in row 251 is not counted, one in row 250 is");
