// c314: in a file of more than one currency whose values all fit one (a "kept" file, c265), the line says which currency the value
// totals are in, or "the currency of the values" where the values' own marks leave several. Spec: Climate/specs/c314 (Test plan 1
// to 5). Every wanted line is written out by hand.
import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import { PDFDocument, PDFArray, decodePDFRawStream } from "pdf-lib";
import { cleanAssets } from "../../src/input.js";
import { readSum, moneyMarks, mixedCurrencies, mixedNote, valuesFit, unreadSums, unreadNote } from "../../src/sums.js";
import { screenPortfolio, buildResult } from "../../src/screen.js";
import { reportText } from "../../src/text.js";
import { buildPdf } from "../../src/report.js";
import { DOWNTIME_NOTE } from "../../src/charts.js";
import { handleApi, serveExport } from "../../src/api.js";
import { REPORT, LINKS } from "../../src/config.js";
import cardHtml from "../../src/app.generated.js";
import { fakeEnv } from "../env.mjs";
import { ok, eq, sample } from "./check.mjs";

const times = (hay, needle) => hay.split(needle).length - 1;

const POINT = {
  london: { latitude: 51.5049, longitude: -0.0195, type: "Office", country: "United Kingdom" },
  houston: { latitude: 29.7355, longitude: -95.2700, type: "Industrial", country: "United States" },
};
const at = (name, point, money) => ({ name, ref: name, ...POINT[point], ...money });
// two assets, A in London and B in Houston, each mark written before its figure
const pair = (av, ar, bv, br) => [at("A", "london", { value: `${av} 1000000`, revenue: `${ar} 100000` }), at("B", "houston", { value: `${bv} 2000000`, revenue: `${br} 200000` })];
const screen = async (list, opts = {}) => buildResult(await screenPortfolio(list, fakeEnv(), opts), "2026-12-31");

// ---------------- the lines, by hand
const ONE_SPLIT = "1 asset has a value and a revenue that no single currency fits, so it has no annual loss or present value in money. All other money figures of each asset stay";
const many = (n) => `${n} assets have a value and a revenue that no single currency fits, so they have no annual loss or present value in money. All other money figures of each asset stay`;
const named = (list, code, rest) => `The figures are in more than one currency (${list}). Totals (in ${code}, which fits all the values) and shares of value and damage can be given. Totals that add the revenues (annual loss, present value in money) cannot, as the revenues do not all fit ${code}. ${rest}, in the currency given for them. For all totals, give every figure in one currency.`;
const several = (list, rest) => `The figures are in more than one currency (${list}). Totals (in the currency of the values) and shares of value and damage can be given. Totals that add the revenues (annual loss, present value in money) cannot, as the revenues do not all fit that currency. ${rest}, in the currency given for them. For all totals, give every figure in one currency.`;
const mainLine = (list, rest) => `The figures are in more than one currency (${list}), so no money total, value-weighted share or largest event loss is given across the assets. ${rest}, in the currency given for them. For totals, give every figure in one currency.`;

// ---------------- the card's upload box and summary
const app = readFileSync(new URL("../../src/app.html", import.meta.url), "utf8");
const fnIn = (source, name) => (source.match(new RegExp(`^  function ${name}\\(.*\\}$`, "m")) || source.match(new RegExp(`^  function ${name}\\([^]*?^  \\}$`, "m")) || [""])[0];
const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const piece = (app.match(/^  var ALIASES = [^]*?^  function takeRows\([^]*?^  \}$/m) || [""])[0];
const S = { upload: {} };
const card = new Function("S", "render", "esc", "CFG", "unreadSums", "unreadNote", "readSum", "moneyMarks", "mixedCurrencies", "mixedNote", "valuesFit",
  `${piece}\n${fnIn(app, "uploadHtml")}\nreturn { takeRows: takeRows, uploadHtml: uploadHtml };`)(
  S, () => {}, esc, { maxAssets: 250, maxGeocode: 25 }, unreadSums, unreadNote, readSum, moneyMarks, mixedCurrencies, mixedNote, valuesFit);
const boxOf = (list) => {
  S.upload = {};
  card.takeRows([["Name", "Latitude", "Longitude", "Value", "Revenue"], ...list.map((a) => [a.name, String(a.latitude), String(a.longitude), a.value, a.revenue])], "file.csv");
  return card.uploadHtml();
};
const FNS = ["esc", "whyNot", "chip", "chipLabel", "horizon", "scenLabel", "fmtN", "fmtP", "fmtD", "hz", "sortedAssets", "summaryHtml", "tableHtml", "sizeBasis"];
const summaryOf = (full) => {
  const state = { result: full, horizon: "ssp245_2050", fam: "ssp", scen: { ssp: "245", rcp: "45" }, view: "impacts", sort: { key: "loss", dir: -1 }, sel: null };
  const CFG = { bands: full.bands, hazards: full.hazards, horizons: full.horizons, years: full.years, scenarios: full.scenarios, families: full.families };
  return new Function("S", "CFG", "BANDS", "HZ", "MONEY", "DOWNTIME_NOTE", "mixedNote", `${FNS.map((n) => fnIn(cardHtml, n)).join("\n")}\nreturn summaryHtml();`)(
    state, CFG, [null, ...full.bands], full.hazards, full.money_hazards, DOWNTIME_NOTE, mixedNote);
};

// ---------------- the downloads, made through /api/export from the card's own bodies
const click = async (result) => {
  const state = { exp: { busy: null, url: {}, status: "", error: false }, result }, bodies = {};
  const exportAs = new Function("S", "renderResult", "captureMap", "api", "host", "MIME", `${fnIn(app, "exportAs")}\nreturn exportAs;`)(state, () => {},
    () => Promise.resolve(null), (path, body) => { bodies[body.format] = JSON.parse(JSON.stringify(body)); return Promise.resolve({ url: "u", filename: "f" }); }, { download: () => {} }, {});
  for (const fmt of ["csv", "xlsx", "pdf", "zip"]) { exportAs(fmt); await new Promise((r) => setTimeout(r, 5)); }
  return bodies;
};
const env = fakeEnv();
const download = async (body) => {
  const res = await handleApi("/api/export", new Request("https://x/api/export", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), env, "https://x");
  const [, id, ext] = (await res.json()).url.match(/\/export\/([^.]+)\.(\w+)$/);
  return new Uint8Array(await (await serveExport(id, ext, env)).arrayBuffer());
};
const unzip = (bytes) => {
  const b = Buffer.from(bytes), files = {};
  let eo = b.length - 22; while (b.readUInt32LE(eo) !== 0x06054b50) eo--;
  let off = b.readUInt32LE(eo + 16);
  for (let k = 0; k < b.readUInt16LE(eo + 10); k++) {
    const m = b.readUInt16LE(off + 10), cs = b.readUInt32LE(off + 20), nl = b.readUInt16LE(off + 28), lo = b.readUInt32LE(off + 42);
    const name = b.toString("utf8", off + 46, off + 46 + nl), ds = lo + 30 + b.readUInt16LE(lo + 26) + b.readUInt16LE(lo + 28);
    files[name] = m === 8 ? inflateRawSync(b.subarray(ds, ds + cs)) : b.subarray(ds, ds + cs);
    off += 46 + nl + b.readUInt16LE(off + 30) + b.readUInt16LE(off + 32);
  }
  return files;
};
// page by page, each string with its baseline
const placedPages = async (bytes) => {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((p) => {
    const c = p.node.Contents();
    const streams = c instanceof PDFArray ? c.asArray().map((r) => doc.context.lookup(r)) : [c];
    const body = streams.map((s) => Buffer.from(decodePDFRawStream(s).decode()).toString("latin1")).join("\n");
    return [...body.matchAll(/1 0 0 1 (-?[\d.]+) (-?[\d.]+) Tm\s*<([0-9A-Fa-f]+)>\s*Tj/g)].map((m) => ({ y: Number(m[2]), s: Buffer.from(m[3], "hex").toString("latin1") }));
  });
};
const joined = (page) => page.map((q) => q.s).join(" ").replace(/\s+/g, " ");
// the text of each place that shows a screened result
const places = async ({ full, text, compact }) => {
  const bodies = await click(full), made = {};
  for (const fmt of ["csv", "xlsx", "pdf", "zip"]) made[fmt] = await download(bodies[fmt]);
  const zipped = unzip(made.zip);
  return {
    "card summary": summaryOf(full),
    "short summary": text,
    "compact note": compact.note,
    "text report": reportText(full),
    CSV: Buffer.from(made.csv).toString("utf8"),
    workbook: unzip(made.xlsx)["xl/worksheets/sheet1.xml"].toString("utf8"),
    "PDF page 1": joined((await placedPages(made.pdf))[0]),
    "ZIP README": zipped[Object.keys(zipped).find((f) => f.endsWith("/README.txt"))].toString("utf8"),
  };
};

// ---------------- 1 and 2: the seven rows of the spec's Formula B, as A's value and revenue, then B's
const ROWS = [
  ["GBP", "GBP", "GBP", "JPY", named("GBP and JPY", "GBP", ONE_SPLIT)],
  ["USD", "EUR", "USD", "EUR", named("USD and EUR", "USD", many(2))],
  ["$", "EUR", "USD", "EUR", named("EUR and USD", "USD", many(2))],
  ["£", "EUR", "GBP", "EUR", named("EUR and GBP", "GBP", many(2))],
  ["£", "EUR", "£", "EUR", several("£ and EUR", many(2))],
  ["$", "CAD", "$", "GBP", several("CAD and GBP", ONE_SPLIT)],
  ["GBP", "GBP", "JPY", "GBP", mainLine("GBP and JPY", ONE_SPLIT)],
];
for (const [i, [av, ar, bv, br, want]] of ROWS.entries()) {
  const list = pair(av, ar, bv, br), what = `values ${av} and ${bv}, revenues ${ar} and ${br}`;
  eq((await screen(list)).text.split("\n")[1], want, `c314 test 1, row ${i + 1} (${what}): the line in the short summary`);
  eq(times(boxOf(list), esc(want)), 1, `c314 test 2, row ${i + 1} (${what}): the upload box has the same line`);
}
// the box and the summary in a browser use the card's own copy of src/sums.js, so it has to be this one
ok(cardHtml.includes(readFileSync(new URL("../../src/sums.js", import.meta.url), "utf8").replace(/^export \{[^}]*\};?\s*$/m, "")), "c314: the built card carries this src/sums.js");
// the spec's two examples, letter for letter
eq((await screen(pair("GBP", "GBP", "GBP", "JPY"))).text.split("\n")[1], "The figures are in more than one currency (GBP and JPY). Totals (in GBP, which fits all the values) and shares of value and damage can be given. Totals that add the revenues (annual loss, present value in money) cannot, as the revenues do not all fit GBP. 1 asset has a value and a revenue that no single currency fits, so it has no annual loss or present value in money. All other money figures of each asset stay, in the currency given for them. For all totals, give every figure in one currency.", "c314: the spec's example with a code");
eq((await screen([at("A", "houston", { value: "£1,000,000", revenue: "€500,000" })])).text.split("\n")[1], "The figures are in more than one currency (£ and EUR). Totals (in the currency of the values) and shares of value and damage can be given. Totals that add the revenues (annual loss, present value in money) cannot, as the revenues do not all fit that currency. 1 asset has a value and a revenue that no single currency fits, so it has no annual loss or present value in money. All other money figures of each asset stay, in the currency given for them. For all totals, give every figure in one currency.", "c314: the spec's example without a code");

// ---------------- 3: a value in EUR on an asset that is not located changes no word
{
  const want = named("GBP and JPY", "GBP", ONE_SPLIT);
  const got = await screen([...pair("GBP", "GBP", "GBP", "JPY"), { name: "D", ref: "D", address: "1 Nowhere Street", value: "EUR 5" }], { search: false });
  eq([got.full.summary.located, got.full.assets.length, got.full.assets[2].location, got.full.assets[2].value_currency], [2, 3, null, "EUR"], "c314 test 3: D is listed, in EUR, and not located");
  for (const [place, s] of Object.entries(await places(got))) eq(times(s, place === "card summary" ? esc(want) : want), 1, `c314 test 3, ${place}: the line still names GBP`);
}

// ---------------- 4: with no assets, and without value totals
{
  const assets = cleanAssets(pair("GBP", "GBP", "GBP", "JPY")).assets, m = mixedCurrencies(assets);
  eq(valuesFit(assets), true, "c314 test 4: a kept file");
  eq(mixedNote(m, true), several("GBP and JPY", ONE_SPLIT), "c314 test 4: with no assets passed, the wording without a code");
  eq([mixedNote(m), mixedNote(m, false, assets)], Array(2).fill(mainLine("GBP and JPY", ONE_SPLIT)), "c314 test 4: without value totals, main's words");
}

// ---------------- 5: page 1 of the PDF with values in "$" and revenues in eight currencies, as c265's test 7. "BRL" is one of the
// currencies of "$", so the list leaves "$" out and the asset with a BRL revenue is not split: 11 of the 12 are (spec review, round 0).
const CUT = /^(\d+) of the (\d+) most exposed shown; every asset is in the Assets and scores table$/;
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x02, 0x58, 0x04, 0xb0, 0x01, 0x01, 0x11, 0x00, 0xff, 0xd9]);   // only a header, 1200 x 600
const EIGHT = ["GBP", "EUR", "JPY", "CHF", "SEK", "INR", "BRL", "ZAR"];
const UNREAD = [["no", null], ["a short", { count: 1, first: "12 mdr kr" }], ["the longest", { count: 500, first: "W".repeat(30) }]];
const rowsShown = [];
{
  const { rows: sampleRows } = await sample();
  const { full } = await screen(sampleRows.map((r, i) => ({ ...r, value: `$ ${r.value}`, revenue: `${EIGHT[i % 8]} ${r.revenue}` })));
  const want = several("GBP, EUR, JPY, CHF, SEK, INR and others", many(11));
  const worst = full.assets.filter((a) => a.overall).sort((a, b) => b.overall.ssp585_2050.score - a.overall.ssp585_2050.score || (b.risk.per.ssp585_2050.ead_pct - a.risk.per.ssp585_2050.ead_pct)).slice(0, 8);
  eq([worst.length, new Set(worst.map((a) => a.name.slice(0, 12))).size, full.summary.total_value], [8, 8, 480000000], "c314 test 5: a kept file, eight names to find");
  const check = async (result, image, what) => {
    const p1 = (await placedPages(await buildPdf({ result, image, reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: LINKS.pdfFooter })))[0];
    const shown = worst.filter((a) => p1.some((q) => q.s.startsWith(a.name.slice(0, 12)))).length;
    const cuts = p1.map((q) => q.s.match(CUT)).filter(Boolean);
    eq(cuts.map((m) => [Number(m[1]), Number(m[2])]), shown < 8 ? [[shown, 8]] : [], `c314 test 5, ${what}: the cut line tells the truth`);
    ok(shown > 0, `c314 test 5, ${what}: the list has a row`);
    eq(p1.filter((q) => q.y < 30 && !q.s.startsWith("Indicative screening by")).map((q) => q.s), [], `c314 test 5, ${what}: nothing below the page's foot`);
    eq(times(joined(p1), want), 1, `c314 test 5, ${what}: the whole line is on page 1`);
    return { shown, p1 };
  };
  for (const [picture, image] of [["no picture", null], ["a picture", JPEG]]) {
    for (const [noteName, unread] of UNREAD) {
      const what = `${picture}, ${noteName} unread note`;
      rowsShown.push(`${what}: ${(await check(unread ? { ...full, unread } : full, image, what)).shown} of 8`);
    }
  }
  // the worst case with c220's pointer on deep water as well, which one asset marked as on the 1 km map brings out
  const jumped = { ...full, unread: UNREAD[2][1], assets: full.assets.map((a, i) => (i ? a : { ...a, region: { ...a.region, river_map_reason: "depth_jump" } })) };
  const worstCase = await check(jumped, JPEG, "with the pointer");
  ok(joined(worstCase.p1).includes("the 90 m map reads deep water that AFC does not rely on"), "c314 test 5: the pointer is there");
  rowsShown.push(`a picture, the longest unread note and the deep water pointer: ${worstCase.shown} of 8`);
}

process.setMaxListeners(process.getMaxListeners() + 1);
process.on("exit", () => console.log(`c314 for the build notes, rows of "Most exposed assets" with values in $: ${rowsShown.join("; ")}`));
