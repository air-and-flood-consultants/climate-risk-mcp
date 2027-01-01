// c265: in a file of more than one currency, the totals that rest on the values alone stay where every value has a currency
// mark and one currency fits them all: total value, share of value at High or above, damage a year and as a share of value,
// largest event loss, present value of damage as a share of value. Totals that add revenues stay withheld (c257), and the line
// says which is which. Spec: Climate/specs/c265 (Test plan 1 to 9). The lines and wants are written out by hand. "Bare" is the
// same list with plain numbers and no currency. A "kept" file is a mixed one whose value totals are given.
import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import { PDFDocument, PDFArray, decodePDFRawStream } from "pdf-lib";
import { cleanAssets } from "../../src/input.js";
import { readSum, moneyMarks, mixedCurrencies, mixedNote, valuesFit, unreadSums, unreadNote } from "../../src/sums.js";
import { screenPortfolio, buildResult } from "../../src/screen.js";
import { toCsv, toXlsx, xlsxSheets, csvCell } from "../../src/exports.js";
import { buildPdf } from "../../src/report.js";
import { buildLabel } from "../../src/changes.js";
import { reportText } from "../../src/text.js";
import { chartScenarios, chartTreemap, chartBubbles, DOWNTIME_NOTE } from "../../src/charts.js";
import { handleApi, serveExport } from "../../src/api.js";
import { HORIZONS, KEY_HORIZONS, REPORT, LINKS } from "../../src/config.js";
import cardHtml from "../../src/app.generated.js";
import { fakeEnv } from "../env.mjs";
import { ok, eq, sample } from "./check.mjs";

const times = (hay, needle) => hay.split(needle).length - 1;

const POINT = {
  london: { latitude: 51.5049, longitude: -0.0195, type: "Office", country: "United Kingdom" },
  houston: { latitude: 29.7355, longitude: -95.2700, type: "Industrial", country: "United States" },
  miami: { latitude: 25.7617, longitude: -80.1918, type: "Data centre", country: "United States" },
};
const at = (name, point, money = {}) => ({ name, ref: name, ...POINT[point], ...money });
const two = (a, b) => [at("A", "london", a), at("B", "houston", b)];
// Every mixed result made here is held to test 3's rule: a total value exactly where valuesFit holds for the located assets.
const screen = async (list, opts = {}) => {
  const got = buildResult(await screenPortfolio(list, fakeEnv(), opts), "2026-12-30");
  const { summary, assets } = got.full;
  if (summary.mixed) eq(summary.total_value !== null, valuesFit(assets.filter((a) => a.location)), `c265 test 3 (${summary.mixed.currencies}): a total value exactly where valuesFit holds`);
  return got;
};

// ---------------- the lines, by hand
const MIDDLE = "so no money total";
const mainLine = (list, rest) => `The figures are in more than one currency (${list}), so no money total, value-weighted share or largest event loss is given across the assets. ${rest}, in the currency given for them. For totals, give every figure in one currency.`;
const keptLine = (list, rest, code = "GBP") => `The figures are in more than one currency (${list}). Totals (in ${code}, which fits all the values) and shares of value and damage can be given. Totals that add the revenues (annual loss, present value in money) cannot, as the revenues do not all fit ${code}. ${rest}, in the currency given for them. For all totals, give every figure in one currency.`;   // c314: the currency is named
const NO_SPLIT = "Each asset's own money figures stay";
const ONE_SPLIT = "1 asset has a value and a revenue that no single currency fits, so it has no annual loss or present value in money. All other money figures of each asset stay";
const many = (n) => `${n} assets have a value and a revenue that no single currency fits, so they have no annual loss or present value in money. All other money figures of each asset stay`;

// ---------------- 1: Step 0's three files. On main all three gave null for every figure below.
const sums = (vc, v, rc, r) => ({ value: `${vc} ${v}`, revenue: `${rc} ${r}` });
const stepZero = (a, ar, b, br) => two(sums(a, 1000000, ar, 100000), sums(b, 2000000, br, 200000));
const FILES = [
  { n: 1, list: stepZero("GBP", "GBP", "GBP", "JPY"), kept: true, split: [false, true], note: keptLine("GBP and JPY", ONE_SPLIT) },
  { n: 2, list: stepZero("GBP", "GBP", "JPY", "GBP"), kept: false, split: [false, true], note: mainLine("GBP and JPY", ONE_SPLIT) },
  { n: 3, list: stepZero("USD", "EUR", "USD", "EUR"), kept: true, split: [true, true], note: keptLine("USD and EUR", many(2), "USD") },
];
const bare = await screen(two({ value: 1000000, revenue: 100000 }, { value: 2000000, revenue: 200000 }));
const B = bare.full.summary;
eq([B.total_value, B.total_revenue, B.by_horizon.today.high_value_share, B.by_horizon.today.tail_largest.name, B.by_horizon.today.tail_largest.loss],
  [3000000, 300000, 67, "B", 21023], "c265 the bare file: the worked example's total, share and largest event loss");

const VALUE_VIEW = ["high_value_share", "eal", "ead_pct_of_value", "tail_largest"];
const SAME_VIEW = ["counts", "high_or_above", "top_hazards", "mean_ead_pct", "downtime_days", "heat_lost_days"];
const VALUE_PV = ["pct_2050", "pct_2100"];
const MONEY_PV = ["value_2050", "value_2100", "climate_value_2050", "climate_value_2100", "undiscounted_value_2050", "undiscounted_value_2100"];
// an asset whose value and revenue no currency fits (c257): no annual loss and no present value in money
const splitRisk = (risk) => ({
  per: Object.fromEntries(Object.entries(risk.per).map(([h, k]) => [h, { ...k, annual_loss: null }])),
  pv: Object.fromEntries(Object.entries(risk.pv).map(([s, p]) => [s, { ...p, ...Object.fromEntries(MONEY_PV.map((f) => [f, null])) }])),
});
for (const file of FILES) {
  const what = `c265 file ${file.n}`, got = (file.got = await screen(file.list)), s = got.full.summary;
  const want = (v) => (file.kept ? v : null);
  ok(!!s.mixed && s.mixed.assets === file.split.filter(Boolean).length, `${what}: mixed, with its split assets`);
  eq([s.total_value, s.total_revenue, s.assets, s.located], [want(3000000), null, 2, 2], `${what}: total_value and total_revenue`);
  eq([Object.keys(s.by_horizon).length, Object.keys(s.pv).length], [19, 6], `${what}: 19 views and 6 scenarios`);
  for (const [h, view] of Object.entries(s.by_horizon)) {
    const b = B.by_horizon[h];
    eq(Object.keys(view).sort(), [...VALUE_VIEW, ...SAME_VIEW, "annual_loss"].sort(), `${what} ${h}: the fields of a view`);
    ok(VALUE_VIEW.every((k) => b[k] !== null) && b.annual_loss !== null, `${what} ${h}: the bare file has them all`);
    eq(VALUE_VIEW.map((k) => view[k]), VALUE_VIEW.map((k) => want(b[k])), `${what} ${h}: ${VALUE_VIEW.join(", ")}`);
    eq(view.annual_loss, null, `${what} ${h}: annual_loss`);
    eq(SAME_VIEW.map((k) => view[k]), SAME_VIEW.map((k) => b[k]), `${what} ${h}: counts, days, mean and top hazards`);
  }
  for (const [k, p] of Object.entries(s.pv)) {
    eq(Object.keys(p).sort(), [...VALUE_PV, ...MONEY_PV].sort(), `${what} ${k}: the fields of a scenario`);
    eq(VALUE_PV.map((f) => p[f]), VALUE_PV.map((f) => want(B.pv[k][f])), `${what} ${k}: the shares of value`);
    eq(MONEY_PV.map((f) => p[f]), MONEY_PV.map(() => null), `${what} ${k}: every present value in money`);
  }
  eq(got.full.assets.map((a) => a.risk), bare.full.assets.map((a, i) => (file.split[i] ? splitRisk(a.risk) : a.risk)), `${what}: each asset's own figures`);
}

// ---------------- 2: valuesFit, the nine rows of the spec's Formula B, each asset as [value, revenue]
const read = ([value, revenue]) => cleanAssets([{ name: "A", value, revenue }]).assets[0];
const TABLE = [
  [["GBP 1000", "GBP 100"], ["GBP 2000", "JPY 200"], true],
  [["GBP 1000", "GBP 100"], ["JPY 2000", "GBP 200"], false],
  [["USD 1000", "EUR 100"], ["USD 2000", "EUR 200"], true],
  [["$1000", "EUR 100"], ["USD 2000", "EUR 200"], true],
  [["$1000", "CAD 100"], ["$2000", "USD 200"], false],
  [["GBP 1000", "GBP 100"], ["2000", "EUR 200"], false],
  [["1000", "GBP 100"], ["2000", "EUR 200"], false],
  [["£1,200 USD", ""], ["GBP 2000", ""], false],
  [["", "GBP 100"], ["", "EUR 200"], false],
];
eq(TABLE.map(([a, b]) => valuesFit([read(a), read(b)])), TABLE.map((row) => row[2]), "c265 valuesFit: the nine rows");
eq(TABLE.map(([a, b]) => valuesFit([read(b), read(a)])), TABLE.map((row) => row[2]), "c265 valuesFit: the order of the assets does not matter");
eq(valuesFit([]), false, "c265 valuesFit: no asset");
const poundsAndYenRents = two(sums("GBP", 1000, "GBP", 100), sums("GBP", 2000, "JPY", 200));
const away = await screen([...poundsAndYenRents, { name: "D", address: "1 Nowhere Street", value: "EUR 5" }], { search: false });
eq([away.full.summary.located, away.full.summary.total_value, away.full.assets[2].value_currency], [2, 3000, "EUR"], "c265: a EUR value that is not located changes nothing");
const noValue = await screen([...poundsAndYenRents, at("C", "miami", { revenue: "EUR 100" })]);
eq([noValue.full.summary.mixed.currencies, noValue.full.summary.total_value], [["GBP", "JPY", "EUR"], 3000], "c265: a located asset with no value does not count");

// ---------------- 4: the line
const splitList = (n) => [["A", "london"], ["B", "houston"], ["C", "miami"]].map(([name, point], i) => at(name, point, sums("GBP", 1000, i < n ? "JPY" : "GBP", 100)));
const EIGHT = ["GBP", "EUR", "JPY", "CHF", "SEK", "INR", "BRL", "ZAR"];
const noneList = [read(["GBP 1000", ""]), read(["", "JPY 100"])], none = mixedCurrencies(noneList);
eq([none, mixedNote(none, true, noneList)], [{ currencies: ["GBP", "JPY"], assets: 0 }, keptLine("GBP and JPY", NO_SPLIT)], "c265 line: no asset split");
const oneSplit = (await screen(splitList(1))).full;
eq(mixedNote(oneSplit.summary.mixed, true, oneSplit.assets), keptLine("GBP and JPY", ONE_SPLIT), "c265 line: one asset split");
eq((await screen(splitList(3))).text.split("\n")[1], keptLine("GBP and JPY", many(3)), "c265 line: three assets split");
const sevenList = EIGHT.map((code) => read(["GBP 1000", `${code} 100`])), seven = mixedCurrencies(sevenList);
eq(mixedNote(seven, true, sevenList), keptLine("GBP, EUR, JPY, CHF, SEK, INR and others", many(7)), "c265 line: more than six currencies");
for (const [m, rest] of [[none, NO_SPLIT], [{ currencies: ["GBP", "JPY"], assets: 1 }, ONE_SPLIT]]) {
  eq([mixedNote(m), mixedNote(m, false)], Array(2).fill(mainLine("GBP and JPY", rest)), "c265 line: without value totals, c257's words");
}

// ---------------- 5: every place, on files 1, 2 and 3, the downloads made through /api/export from the card's own bodies
const app = readFileSync(new URL("../../src/app.html", import.meta.url), "utf8");
const fnIn = (source, name) => (source.match(new RegExp(`^  function ${name}\\(.*\\}$`, "m")) || source.match(new RegExp(`^  function ${name}\\([^]*?^  \\}$`, "m")) || [""])[0];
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
const plain = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
// a sheet's rows, each cell at its column's place (an empty cell with no style is not written)
const column = (letters) => [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
const sheetRows = (xml) => [...xml.matchAll(/<row r="\d+"[^>]*>([\s\S]*?)<\/row>/g)].map((m) => {
  const row = [];
  for (const c of m[1].matchAll(/<c r="([A-Z]+)\d+"[^>]*?(?:\/>|>([\s\S]*?)<\/c>)/g)) row[column(c[1])] = plain((c[2] || "").match(/<(?:v|t)[^>]*>([\s\S]*?)<\/(?:v|t)>/)?.[1] ?? "");
  return Array.from(row, (x) => x ?? "");
});
const sheetOf = (files, n) => sheetRows(files[`xl/worksheets/sheet${n}.xml`].toString("utf8"));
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
// page 1's "Expected annual losses" table: after its last heading, four strings a view for the seven views
const lossTable = (page) => { const s = page.map((q) => q.s), i = s.indexOf("Downtime days (sum)"); return i < 0 ? [] : s.slice(i + 1, i + 29); };
const viewRows = (rows) => rows.filter((r) => HORIZONS.some((h) => h.label === r[0]));
const pvRows = (rows) => rows.filter((r) => r.length === 10 && /^(SSP|RCP)/.test(r[0]) && r[1] !== "Family");
const pick = (rows, cols) => rows.map((r) => cols.map((i) => r[i]));
const largest = (rows) => rows.filter((r) => String(r[0]).startsWith("Largest 1-in-100"));
// the text report's portfolio table as cells, and its line on the largest event
const portfolio = (text) => text.split("\n## Assets")[0].split("\n").filter((l) => l.startsWith("| ") && !l.startsWith("| ---")).map((l) => l.slice(2, -2).split(" | "));
const largestIn = (text) => text.split("\n").filter((l) => l.startsWith("Largest 1-in-100"));
const keyLines = (text) => text.split("\n").filter((l) => bare.full.horizons.some((h) => KEY_HORIZONS.includes(h.id) && l.startsWith(`${h.label}: `)));

const bareBook = unzip(await toXlsx(bare.full, LINKS.exportFooter));
const bareSum = sheetOf(bareBook, 1), bareVar = sheetOf(bareBook, 4);
const barePdf = await placedPages(await buildPdf({ result: bare.full, image: null, reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: LINKS.pdfFooter }));
const bareReport = reportText(bare.full);
eq([lossTable(barePdf[0]).length, portfolio(bareReport).length, keyLines(bare.text).length, pvRows(bareSum).length, viewRows(bareSum).length], [28, 20, KEY_HORIZONS.length, 6, 19], "c265 places: the bare file's tables are found");

for (const file of FILES) {
  const what = `c265 places, file ${file.n}`, { full, text, compact } = file.got, NOTE = file.note, kept = file.kept;
  const bodies = await click(full), made = {};
  for (const fmt of ["csv", "xlsx", "pdf", "zip"]) made[fmt] = await download(bodies[fmt]);
  const csv = Buffer.from(made.csv).toString("utf8");
  const book = unzip(made.xlsx), sum = sheetOf(book, 1), pages = await placedPages(made.pdf), zipped = unzip(made.zip);
  const readme = zipped[Object.keys(zipped).find((f) => f.endsWith("/README.txt"))].toString("utf8");
  const cellsOfSum = sum.flat(), report = reportText(full);
  const winAnsi = (s) => s.replace(/€/g, "\u0080");

  eq([times(csv, csvCell(NOTE)), cellsOfSum.filter((c) => c === NOTE).length, times(joined(pages[0]), winAnsi(NOTE)), times(readme, NOTE), times(report, NOTE), times(text, NOTE), times(compact.note, NOTE)],
    Array(7).fill(1), `${what}: the line once in the CSV, the workbook, page 1 of the PDF, the ZIP's README, the text report, the short summary and the compact note`);
  const all = [csv, ...Object.values(book).map((b) => b.toString("utf8")), pages.map(joined).join("\n"), readme, text, report, JSON.stringify(compact)];
  eq(all.some((t) => t.includes(MIDDLE)), !kept, `${what}: c257's words ${kept ? "nowhere" : "stay"}`);

  // Excel
  eq([cellsOfSum.filter((c) => c === "n/a").length, sum[1][0].includes("total value 3,000,000")], [kept ? 55 : 143, kept], `${what} Excel: the cells that say n/a, and the total in the subtitle`);
  const VIEW_COLS = [7, 8, 9, 10], PV_COLS = [4, 5];   // share, value rated High or above, damage, damage %; damage to 2050 and 2100
  eq(pick(viewRows(sum), VIEW_COLS), kept ? pick(viewRows(bareSum), VIEW_COLS) : Array(19).fill(Array(4).fill("n/a")), `${what} Excel: the value columns of the views`);
  eq(pick(viewRows(sum), [13]), Array(19).fill(["n/a"]), `${what} Excel: annual loss`);
  eq(pick(pvRows(sum), PV_COLS), kept ? pick(pvRows(bareSum), PV_COLS) : Array(6).fill(["n/a", "n/a"]), `${what} Excel: the present value shares`);
  eq(pick(pvRows(sum), [2, 3, 6, 7, 8, 9]), Array(6).fill(Array(6).fill("n/a")), `${what} Excel: the present values in money`);
  eq(largest(sum), kept ? largest(bareSum) : [], `${what} Excel: the largest event row`);
  const vr = sheetOf(book, 4);
  eq(vr.map((row, i) => row.some((c, j) => c !== bareVar[i][j])), [false, ...file.split], `${what} Excel, Value at risk: only a split asset's row differs`);
  ok(vr.every((row, i) => row.every((c, j) => c === bareVar[i][j] || c === "")), `${what} Excel, Value at risk: and only by empty cells`);

  // PDF page 1
  eq(pages[0].filter((q) => q.s === "n/a").length, kept ? 0 : 14, `${what} PDF: n/a in the money columns`);
  eq(lossTable(pages[0]).filter((_, i) => i % 4 === 1 || i % 4 === 2), kept ? lossTable(barePdf[0]).filter((_, i) => i % 4 === 1 || i % 4 === 2) : Array(14).fill("n/a"), `${what} PDF: damage a year and % of value`);
  ok(!joined(pages[0]).includes("Present value of losses"), `${what} PDF: the line takes the present value paragraph's place`);

  // the short summary and the compact result
  eq(keyLines(text), kept ? keyLines(bare.text) : keyLines(bare.text).map((l) => l.replace(/ Expected annual damage .*$/, "")), `${what} short summary: each view`);
  eq([/Expected annual damage/.test(text), /Present value of expected losses/.test(text)], [kept, false], `${what} short summary: damage, and no present value`);
  eq(compact.summary.total_value, kept ? 3000000 : null, `${what} compact: total_value`);
  eq(compact.summary.expected_annual_damage, kept ? bare.compact.summary.expected_annual_damage : Object.fromEntries(KEY_HORIZONS.map((k) => [k, { value: null, pct_of_value: null }])), `${what} compact: expected annual damage`);
  ok(Object.values(compact.summary.present_value_of_losses).flatMap(Object.values).every((v) => v === null), `${what} compact: no present value`);

  // the text report
  const table = portfolio(report), bareTable = portfolio(bareReport), drop = (rows, names) => rows.map((r) => r.filter((_, i) => !names.includes(rows[0][i])));
  eq(table, drop(bareTable, ["Annual loss incl. disruption", ...(kept ? [] : ["Value at High or above", "Expected annual damage", "Damage % of value"])]), `${what} text report: the portfolio table`);
  eq(largestIn(report), kept ? largestIn(bareReport) : [], `${what} text report: the largest event`);
  eq([report.includes("Present value of expected losses ("), largestIn(bareReport).length], [false, 1], `${what} text report: no present value sentence`);
}

// ---------------- 6: some assets with no value; the scenario chart's subtitle; the other charts stay
const SHORT = "for the others, any annual loss is disruption only and includes no damage.";
const COVERED = "in the table below, value at High or above, expected annual damage and damage % of value cover those only.";
const keptSome = (await screen(two(sums("GBP", 1000, "GBP", 100), { revenue: "JPY 200" }))).full;
const caseTwoSome = (await screen([...two({ value: "GBP 1000" }, { value: "JPY 1000" }), at("C", "miami", { revenue: "GBP 5" })])).full;
const oneSome = (await screen(two({ value: "GBP 1000" }, { revenue: "GBP 5" }))).full;
eq([!!keptSome.summary.mixed, keptSome.summary.total_value, !!caseTwoSome.summary.mixed, caseTwoSome.summary.total_value, "mixed" in oneSome.summary], [true, 1000, true, null, false], "c265 some: a kept file, case 2 and one currency");
const someLine = (full) => reportText(full).split("\n").filter((l) => l.includes("located assets have a value:"));
eq(someLine(keptSome), [`1 of 2 located assets have a value: ${COVERED} For the others, any annual loss is disruption only and includes no damage.`], "c265 text report: a kept file");
eq(someLine(caseTwoSome), [`2 of 3 located assets have a value: ${SHORT}`], "c265 text report: case 2");
eq(someLine(oneSome), [`1 of 2 located assets have a value: ${COVERED} All other money figures here, such as annual loss and present values, leave out damage to the rest.`], "c265 text report: one currency");
ok(sheetRows(xlsxSheets(keptSome, "")[0].xml)[1][0].endsWith(`total value 1,000 (1 of 2 located assets have a value) · ${buildLabel(keptSome)}`), "c265 Excel: the subtitle says how many have a value");
const KEPT_SUB = "Mean across assets, % of value a year (no total annual loss: more than one currency)";
const [kept1, case2] = [FILES[0].got.full, FILES[1].got.full];
eq([chartScenarios(kept1, "ssp").subtitle, chartScenarios(case2, "ssp").subtitle],
  [KEPT_SUB, "Mean across assets, % of value a year (no money total: more than one currency)"], "c265 lines chart: the two subtitles");
const keptPdf = (await placedPages(await buildPdf({ result: kept1, image: null, reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: LINKS.pdfFooter }))).map(joined).join(" ");
ok(times(keptPdf, KEPT_SUB) > 0 && !keptPdf.includes("no money total"), "c265 PDF: the subtitle is whole");
ok(chartTreemap(kept1, "ssp585_2050").subtitle.includes("tile size = damage % of value"), "c265 tiles chart: still in % of value");
const circles = (chart) => new Set(chart.items.filter((i) => i.t === "circle").map((i) => i.r)).size;
eq([circles(chartBubbles(kept1, "ssp585_2050")), circles(chartBubbles(bare.full, "ssp585_2050"))], [1, 2], "c265 bubbles: still one size");

// ---------------- 7: page 1 of the PDF for a kept file, as c257's test 15. Also printed for the build notes: the rows with
// c257's words for the same files (total_value taken away, which changes only the line and the two money columns).
const CUT = /^(\d+) of the (\d+) most exposed shown; every asset is in the Assets and scores table$/;
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x02, 0x58, 0x04, 0xb0, 0x01, 0x01, 0x11, 0x00, 0xff, 0xd9]);   // only a header, 1200 x 600
const { rows: sampleRows, res } = await sample();
const MIXES = [
  ["revenues in two currencies", (r, i) => ({ ...r, value: `GBP ${r.value}`, revenue: `${i % 2 ? "GBP" : "JPY"} ${r.revenue}` })],
  ["revenues in eight currencies", (r, i) => ({ ...r, value: `GBP ${r.value}`, revenue: `${EIGHT[i % 8]} ${r.revenue}` })],
];
const UNREAD = [["no", null], ["a short", { count: 1, first: "12 mdr kr" }], ["the longest", { count: 500, first: "W".repeat(30) }]];
const rowsShown = [];
for (const [mixName, money] of MIXES) {
  const { full } = await screen(sampleRows.map(money));
  const worst = full.assets.filter((a) => a.overall).sort((a, b) => b.overall.ssp585_2050.score - a.overall.ssp585_2050.score || (b.risk.per.ssp585_2050.ead_pct - a.risk.per.ssp585_2050.ead_pct)).slice(0, 8);
  eq([worst.length, new Set(worst.map((a) => a.name.slice(0, 12))).size, !!full.summary.mixed, full.summary.total_value], [8, 8, true, 480000000], `c265 PDF rows, ${mixName}: a kept file`);
  const check = async (result, image, what) => {
    const p1 = (await placedPages(await buildPdf({ result, image, reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: LINKS.pdfFooter })))[0];
    const shown = worst.filter((a) => p1.some((q) => q.s.startsWith(a.name.slice(0, 12)))).length;
    const cuts = p1.map((q) => q.s.match(CUT)).filter(Boolean);
    eq(cuts.map((m) => [Number(m[1]), Number(m[2])]), shown < 8 ? [[shown, 8]] : [], `c265 PDF rows, ${what}: the cut line tells the truth`);
    ok(shown > 0, `c265 PDF rows, ${what}: the list has a row`);
    eq(p1.filter((q) => q.y < 30 && !q.s.startsWith("Indicative screening by")).map((q) => q.s), [], `c265 PDF rows, ${what}: nothing below the page's foot`);
    eq(times(joined(p1), mixedNote(result.summary.mixed, result.summary.total_value != null, result.assets.filter((a) => a.location))), 1, `c265 PDF rows, ${what}: the whole line is on page 1`);
    return { shown, p1 };
  };
  const mainWords = (result) => ({ ...result, summary: { ...result.summary, total_value: null } });
  for (const [picture, image] of [["no picture", null], ["a picture", JPEG]]) {
    for (const [noteName, unread] of UNREAD) {
      const what = `${mixName}, ${picture}, ${noteName} unread note`, result = unread ? { ...full, unread } : full;
      rowsShown.push(`${what}: ${(await check(result, image, what)).shown} of 8 (c257's words ${(await check(mainWords(result), image, `${what}, c257's words`)).shown})`);
    }
  }
  // the worst case with c220's pointer on deep water as well, which one asset marked as on the 1 km map brings out
  const jumped = { ...full, unread: UNREAD[2][1], assets: full.assets.map((a, i) => (i ? a : { ...a, region: { ...a.region, river_map_reason: "depth_jump" } })) };
  const worstCase = await check(jumped, JPEG, `${mixName}, with the pointer`);
  ok(joined(worstCase.p1).includes("the 90 m map reads deep water that AFC does not rely on"), `c265 PDF rows, ${mixName}: the pointer is there`);
  rowsShown.push(`${mixName}, a picture, the longest unread note and the deep water pointer: ${worstCase.shown} of 8`);
}

// ---------------- 8: the card
const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const piece = (app.match(/^  var ALIASES = [^]*?^  function takeRows\([^]*?^  \}$/m) || [""])[0];
const S = { upload: {} };
const card = new Function("S", "render", "esc", "CFG", "unreadSums", "unreadNote", "readSum", "moneyMarks", "mixedCurrencies", "mixedNote", "valuesFit",
  `${piece}\n${fnIn(app, "uploadHtml")}\nreturn { takeRows: takeRows, uploadHtml: uploadHtml };`)(
  S, () => {}, esc, { maxAssets: 250, maxGeocode: 25 }, unreadSums, unreadNote, readSum, moneyMarks, mixedCurrencies, mixedNote, valuesFit);
const HEADER = ["Name", "Latitude", "Longitude", "Value", "Revenue"];
const FNS = ["esc", "whyNot", "chip", "chipLabel", "horizon", "scenLabel", "fmtN", "fmtP", "fmtD", "hz", "sortedAssets", "summaryHtml", "tableHtml", "sizeBasis"];
eq(FNS.filter((n) => !fnIn(cardHtml, n)), [], "c265 card: the functions under test were found");
const shown = (full, view = "impacts") => {
  const state = { result: full, horizon: "ssp245_2050", fam: "ssp", scen: { ssp: "245", rcp: "45" }, view, sort: { key: "loss", dir: -1 }, sel: null };
  const CFG = { bands: full.bands, hazards: full.hazards, horizons: full.horizons, years: full.years, scenarios: full.scenarios, families: full.families };
  return new Function("S", "CFG", "BANDS", "HZ", "MONEY", "DOWNTIME_NOTE", "mixedNote", `${FNS.map((n) => fnIn(cardHtml, n)).join("\n")}\nreturn { summaryHtml, tableHtml, sortedAssets, sizeBasis };`)(
    state, CFG, [null, ...full.bands], full.hazards, full.money_hazards, DOWNTIME_NOTE, mixedNote);
};
const bareSummary = shown(bare.full).summaryHtml();
const damage = (html) => (html.match(/Expected damage <strong>[^<]*<\/strong> a year \([^)]*of value\)/) || [null])[0];
const share = (html) => (html.match(/, \d+% of the value given/) || [null])[0];
ok(damage(bareSummary) && share(bareSummary) && bareSummary.includes("Present value of losses"), "c265 card: the bare file's summary has all three");
for (const file of FILES) {
  const what = `c265 card, file ${file.n}`, html = shown(file.got.full).summaryHtml();
  eq([times(html, esc(file.note)), damage(html), share(html)], [1, file.kept ? damage(bareSummary) : null, file.kept ? share(bareSummary) : null], `${what} summary: the line, the damage and the share`);
  eq([html.includes("Average expected damage"), html.includes("Present value of losses")], [!file.kept, false], `${what} summary: no present value sentence`);
  // the upload box, from the rows as they are read from a file
  S.upload = {};
  card.takeRows([HEADER, ...file.list.map((a) => [a.name, String(a.latitude), String(a.longitude), a.value, a.revenue])], "file.csv");
  const box = card.uploadHtml();
  eq([times(box, esc(file.note)), box.includes(MIDDLE)], [1, !file.kept], `${what}: the upload box has ${file.kept ? "the new" : "c257's"} line`);
  const table = shown(file.got.full).tableHtml();
  eq([times(table, 'data-sort="loss"'), times(table, "Annual<br>loss")], [0, 1], `${what} table: the Annual loss column stays and does not sort`);
  eq(shown(file.got.full).sortedAssets().map((a) => a.ref), ["A", "B"], `${what} table: by loss, the file's order stays`);
  const size = (view) => { const s = shown(file.got.full, view).sizeBasis(); return [s.label, s.money, s.on]; };
  eq([size("scores"), size("impacts")], [["value", true, false], ["damage % a year", false, true]], `${what} circles: as in any mixed file`);
}

// ---------------- 9: the 12 samples, bare and every figure marked GBP
const dated = await screen(sampleRows);
const marked = await screen(sampleRows.map((r) => ({ ...r, value: `GBP ${r.value}`, revenue: `GBP ${r.revenue}` })));
const strip = (full) => ({ ...full, assets: full.assets.map(({ value_currency, revenue_currency, ...a }) => a) });
eq([res.full.summary.total_value, "mixed" in res.full.summary, "mixed" in marked.full.summary], [480000000, false, false], "c265 samples: the total, and not mixed");
eq(strip(marked.full).summary, dated.full.summary, "c265 samples in pounds: the summary");
ok(reportText(marked.full) === reportText(dated.full), "c265 samples in pounds: the text report");
ok(toCsv(marked.full, LINKS.exportFooter) === toCsv(dated.full, LINKS.exportFooter), "c265 samples in pounds: the CSV");
eq(xlsxSheets(marked.full, "").map((s) => s.xml), xlsxSheets(dated.full, "").map((s) => s.xml), "c265 samples in pounds: the workbook");

process.setMaxListeners(process.getMaxListeners() + 1);
process.on("exit", () => console.log(`c265 for the build notes, rows of "Most exposed assets" in a kept file: ${rowsShown.join("; ")}`));
