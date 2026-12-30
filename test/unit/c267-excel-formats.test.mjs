// c267: a currency shown only by an Excel cell's number format. The upload box reads the sign or code that a number format
// whose text the file carries names, for the value and revenue cells only, and hands it to c257's rule as that figure's currency.
// Spec: Climate/specs/c267 (Formula A to D, Test plan 1 to 12). The wants are written out by hand.
// c279: the same for a built-in number (below 164) whose text the file carries (Climate/specs/c279, Test plan 1 to 7).
import { readFileSync } from "node:fs";
import { PDFDocument, PDFArray, decodePDFRawStream } from "pdf-lib";
import { readSum, sumCurrency, moneyMarks, mixedCurrencies, mixedNote, unreadSums, unreadNote, valuesFit } from "../../src/sums.js";
import { handleApi } from "../../src/api.js";
import { screenPortfolio, buildResult } from "../../src/screen.js";
import { zip, toCsv, xlsxSheets } from "../../src/exports.js";
import { buildPdf } from "../../src/report.js";
import { reportText } from "../../src/text.js";
import { REPORT, LINKS } from "../../src/config.js";
import { fakeEnv } from "../env.mjs";
import { ok, eq } from "./check.mjs";
import cardHtml from "../../src/app.generated.js";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const times = (hay, needle) => hay.split(needle).length - 1;
const app = read("src/app.html");
const fnSrc = (name) => (app.match(new RegExp(`^  function ${name}\\(.*\\}$`, "m")) || app.match(new RegExp(`^  function ${name}\\([^]*?^  \\}$`, "m")) || [""])[0];
// u16 to readXlsx and formatMark; then the mapper and takeRows, as c257's test cuts them
const reader = (app.match(/^  function u16\([^]*?(?=^  var ALIASES = )/m) || [""])[0];
const piece = (app.match(/^  var ALIASES = [^]*?^  function takeRows\([^]*?^  \}$/m) || [""])[0];
ok(reader.includes("function readXlsx(") && reader.includes("function formatMark(") && piece.length > 500, "c267: the card's reader, formatMark and takeRows were found in app.html");

// ---- Node has no DOMParser. This one has only what readXlsx calls, with the five XML entities decoded. Text that is not
// well-formed XML gives a document that holds a parsererror element beside whatever was read before it, as a browser's does.
const unxml = (s) => s.replace(/&(amp|lt|gt|quot|apos);/g, (m, e) => ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" })[e]);
class Node {
  constructor(tag, attrs = {}) { this.tag = tag; this.attrs = attrs; this.kids = []; }
  getElementsByTagName(tag) { const out = []; const walk = (n) => { for (const k of n.kids) if (typeof k !== "string") { if (k.tag === tag) out.push(k); walk(k); } }; walk(this); return out; }
  getAttribute(name) { return Object.hasOwn(this.attrs, name) ? this.attrs[name] : null; }
  getAttributeNS(ns, name) { return this.getAttribute(`r:${name}`); }
  get textContent() { return this.kids.map((k) => (typeof k === "string" ? k : k.textContent)).join(""); }
}
class Parser {
  parseFromString(text) {
    const root = new Node("#document"), stack = [root];
    let bad = false;
    for (const m of text.matchAll(/<\?[^>]*\?>|<\/([\w:]+)\s*>|<([\w:]+)((?:\s+[\w:]+="[^"<]*")*)\s*(\/?)>|([^<]+)|</g)) {
      const top = stack[stack.length - 1];
      if (m[1]) { if (top.tag !== m[1]) { bad = true; break; } stack.pop(); }
      else if (m[2]) {
        const node = new Node(m[2], Object.fromEntries([...m[3].matchAll(/([\w:]+)="([^"]*)"/g)].map((a) => [a[1], unxml(a[2])])));
        top.kids.push(node);
        if (!m[4]) stack.push(node);
      } else if (m[5]) top.kids.push(unxml(m[5]));
      else if (m[0] === "<") { bad = true; break; }
    }
    if (bad || stack.length > 1 || !root.kids.some((k) => typeof k !== "string")) root.kids.push(new Node("parsererror"));
    return root;
  }
}
eq([new Parser().parseFromString("<a><b/></a>").getElementsByTagName("parsererror").length, ...["not XML", "<a><b></a>", "<a><b/>"].map((t) => new Parser().parseFromString(t).getElementsByTagName("parsererror").length)],
  [0, 1, 1, 1], "c267 parser: only broken text holds a parsererror");

const S = { upload: {} };
const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const card = new Function("S", "render", "esc", "CFG", "unreadSums", "unreadNote", "readSum", "moneyMarks", "mixedCurrencies", "mixedNote", "sumCurrency", "DOMParser", "valuesFit",
  `${reader}\n${piece}\n${fnSrc("uploadHtml")}\nreturn { readXlsx: readXlsx, formatMark: formatMark, takeRows: takeRows, uploadHtml: uploadHtml };`)(
  S, () => {}, esc, { maxAssets: 250, maxGeocode: 25 }, unreadSums, unreadNote, readSum, moneyMarks, mixedCurrencies, mixedNote, sumCurrency, Parser, valuesFit);

// ---- workbooks, made by hand
const xml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const xf = (numFmtId, more = "") => `<xf numFmtId="${numFmtId}"${more}/>`;
const numFmts = (list) => `<numFmts count="${list.length}">${list.map(([id, code]) => `<numFmt numFmtId="${id}" formatCode="${xml(code)}"/>`).join("")}</numFmts>`;
// cell style 0 is General; style i + 1 is formats[i], a custom format numbered 164 + i
const stylesOf = (...formats) => "<styleSheet>" + numFmts(formats.map((code, i) => [164 + i, code])) +
  `<cellXfs count="${formats.length + 1}">${xf(0)}${formats.map((_, i) => xf(164 + i)).join("")}</cellXfs></styleSheet>`;
const styled = (s) => (s === undefined ? "" : ` s="${s}"`);
const num = (ref, v, s) => `<c r="${ref}"${styled(s)}><v>${v}</v></c>`;
const txt = (ref, t, s) => `<c r="${ref}"${styled(s)} t="inlineStr"><is><t>${xml(t)}</t></is></c>`;
const sheetOf = (rows) => `<?xml version="1.0" encoding="UTF-8"?><worksheet><sheetData>${rows.map((cells, i) => `<row r="${i + 1}">${cells.join("")}</row>`).join("")}</sheetData></worksheet>`;
const header = (...names) => names.map((n, i) => txt(`${"ABCDEFG"[i]}1`, n));
// c257's London and Houston points. `a` and `b` are the cells after the three of the point, from column D.
const PLACE = [["A", "51.5049", "-0.0195"], ["B", "29.7355", "-95.2700"]];
const two = (columns, a, b) => [header("name", "latitude", "longitude", ...columns),
  ...PLACE.map(([name, lat, lon], i) => [txt(`A${i + 2}`, name), num(`B${i + 2}`, lat), num(`C${i + 2}`, lon), ...(i ? b : a)])];
const bytesOf = async (rows, styles, more = []) => (await zip([...(styles === null ? [] : [{ name: "xl/styles.xml", data: styles }]), ...more, { name: "xl/worksheets/sheet1.xml", data: sheetOf(rows) }]));
const open = async (bytes) => card.readXlsx(bytes.slice().buffer);
const box = async (bytes) => { S.upload = {}; card.takeRows(await open(bytes), "book.xlsx"); return S.upload; };
const post = async (assets) => (await handleApi("/api/screen", new Request("https://x/api/screen", { method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ assets }) }), fakeEnv(), "https://x")).json();
const marks = (rows) => rows.map((r) => [r.value_currency, r.revenue_currency]);
const NONE = [undefined, undefined];
const MILLION = "1000000", HUNDRED = "100000000";

// ---------------- 1: Step 0's two workbooks. On main, before the change, the first gave a total of 101000000 and no line; the
// second was withheld, "EUR and $". The first one's styles hold the two traps of the worked example: cellStyleXfs has xf
// records of its own, and dxfs has a numFmt numbered 164.
const STYLES = "<styleSheet>" + numFmts([[164, "[$€]#,##0.00"], [165, '"$"#,##0.00']]) +
  `<cellStyleXfs count="2">${xf(0)}${xf(165)}</cellStyleXfs>` +
  `<cellXfs count="3">${xf(0, ' xfId="0"')}${xf(164, ' xfId="0"')}${xf(165, ' xfId="1"')}</cellXfs>` +
  `<dxfs count="1"><dxf><numFmt numFmtId="164" formatCode="[$CAD]#,##0.00"/></dxf></dxfs></styleSheet>`;
const BOOK1 = two(["value"], [num("D2", MILLION, 1)], [num("D3", HUNDRED, 2)]);
const BOOK2 = two(["value"], [txt("D2", "€1,000,000")], [txt("D3", "$100,000,000")]);
const MIXED = { currencies: ["EUR", "$"], assets: 0 };
const one = await box(await bytesOf(BOOK1, STYLES));
eq([one.rows.map((r) => r.value), marks(one.rows)], [[MILLION, HUNDRED], [["EUR", undefined], ["$", undefined]]], "c267 workbook 1: bare texts, each with its format's currency");
const asset = (a) => [a.value, a.value_currency, a.revenue_currency];
const answers = [];
for (const [what, rows] of [["number cells with formats", BOOK1], ["text cells", BOOK2]]) {
  const up = await box(await bytesOf(rows, STYLES));
  eq(times(card.uploadHtml(), esc(mixedNote(MIXED))), 1, `c267 step 0, ${what}: the line once in the upload box`);
  const { structured, text } = await post(up.rows);
  eq([structured.summary.mixed, structured.summary.total_value, structured.summary.assets], [MIXED, null, 2], `c267 step 0, ${what}: mixed, with no total`);
  eq(times(text, mixedNote(MIXED)), 1, `c267 step 0, ${what}: the line once in the answer`);
  answers.push(structured.assets.map(asset));
}
eq(answers, [[[1000000, "EUR", undefined], [100000000, "$", undefined]], [[1000000, "EUR", undefined], [100000000, "$", undefined]]], "c267 step 0: the same asset keys from formats and from typed marks");
// CAD for number 164: CAD is one of the dollars, so the file is not mixed and the total is main's
const cad = (await post((await box(await bytesOf(BOOK1, stylesOf("[$CAD]#,##0.00", '"$"#,##0.00')))).rows)).structured;
eq(["mixed" in cad.summary, cad.summary.total_value], [false, 101000000], "c267: [$CAD] beside \"$\" is not mixed");

// ---------------- 2: format texts from published pages (condition 6 of the orchestrator)
const PAGES = {
  standard: "https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.spreadsheet.numberingformats?view=openxml-3.0.1",   // ISO/IEC 29500-1, 18.8.31
  microsoft: "https://support.microsoft.com/en-us/office/review-guidelines-for-customizing-a-number-format-c0a1d1fa-d3f4-4018-96b7-9c9354dd99f5",
  google: "https://developers.google.com/workspace/sheets/api/guides/formats",
  libreoffice: "https://help.libreoffice.org/latest/en-US/text/shared/01/05020301.html",
  xlsxwriter: "https://xlsxwriter.readthedocs.io/format.html",
  techcommunity: "https://techcommunity.microsoft.com/t5/excel/what-does-the-custom-format-quot-0-00-quot-do/m-p/1425426",
};
// where a page has a token only, the digits "#,##0.00" are added here
const FORMATS = [
  ['"$"#,##0.00', "$", "standard"],
  ['$0.00" Surplus";$-0.00" Shortage"', "$", "standard and microsoft"],
  ['0.00 "dollars"', "$", "standard"],
  ["[$USD-409]#,##0.00", "USD", "standard"],
  ["[Red][<=100];[Blue][>100]", null, "standard"],
  ["[$-404]e/m/d", null, "standard"], ["0%", null, "standard"], ["#,##0", null, "standard"], ["General", null, "standard"], ["@", null, "standard"],
  ["[$€]#,##0.00", "EUR", "google"],
  ["[$CAD]#,##0.00", "CAD", "google"],
  ["[$CAD-1009]#,##0.00", "CAD", "google"],
  ["$#,##0.00;($#,##0.00)", "$", "google"],
  ["#,##0.00 €", "EUR", "libreoffice"],
  ["[$€-407]#,##0.00", "EUR", "libreoffice"],
  ["$_-* 0.--;$-* 0.--;$_-* -", "$", "libreoffice"],
  ["[$$-409]#,##0.00", "$", "xlsxwriter"],                 // $, not US dollars: the language tag is not used
  ['0 "dollar and" .00 "cents"', null, "xlsxwriter"],
  ["#,##0.00\\ _€", null, "techcommunity"],                // _€ is a blank as wide as a euro sign
  ['"$"* #,##0.00\\ _€', "$", "techcommunity"],
];
ok(FORMATS.every(([, , page]) => page.split(" and ").every((p) => p in PAGES)), "c267 formats: every row names a page");
for (const [code, want, page] of FORMATS) eq(card.formatMark(code), want, `c267 format ${code} (${page})`);

// ---------------- 3: one currency by format: every figure of the summary is that of bare numbers
const dollars = (await post((await box(await bytesOf(two(["value"], [num("D2", MILLION, 1)], [num("D3", HUNDRED, 1)]), stylesOf('"$"#,##0.00')))).rows)).structured;
const bare = (await post((await box(await bytesOf(two(["value"], [num("D2", MILLION)], [num("D3", HUNDRED)]), null))).rows)).structured;
eq([bare.summary.total_value, "mixed" in bare.summary], [101000000, false], "c267: the bare workbook's total");
eq(dollars.summary, bare.summary, "c267 one currency by format: the summary is the bare workbook's");
eq(dollars.assets.map((a) => a.value_currency), ["$", "$"], "c267 one currency by format: each asset carries it");

// ---------------- 4 (c279): a built-in number (below 164) is read where the file carries its text, and only there. Each row
// is a value of 1,000,000 at the number and text given, beside 100,000,000 at number 164, [$€]. The texts are those of the
// pages named.
const BUILTIN_PAGES = {
  gridcraft: "https://github.com/storytold/gridcraft/issues/2401",
  xlsxwriter: PAGES.xlsxwriter,
  poi: "https://github.com/apache/poi/blob/trunk/poi/src/test/java/org/apache/poi/ss/usermodel/BaseTestDataFormat.java",
  excelDart: "https://github.com/justkawal/excel/issues/458",
};
const D44 = String.raw`_("$"* #,##0.00_);_("$"* \(#,##0.00\);_("$"* "-"??_);_(@_)`;
const F44 = '_($* #,##0.00_);_($* (#,##0.00);_($* "-"??_);_(@_)';
const WIDE = "\uFFE5";                                    // the wide yen or yuan sign, which AFC's table reads as ¥
const BUILTIN = [
  [44, D44, "$", "gridcraft"],
  [44, F44, "$", "xlsxwriter"],
  [6, String.raw`"£"#,##0;[Red]\-"£"#,##0`, "£", "poi"],
  [42, String.raw`_ "${WIDE}"* #,##0_ ;_ "${WIDE}"* \-#,##0_ ;_ "${WIDE}"* "-"_ ;_ @_ `, "¥", "excelDart"],
  [41, String.raw`_ * #,##0_ ;_ * \-#,##0_ ;_ * "-"_ ;_ @_ `, null, "excelDart"],
  [44, null, null, null],                                 // no text in the file
];
for (const [id, code, mark, page] of BUILTIN) {
  const what = `c279 number ${id}${code === null ? " with no text" : ` (${page})`}`;
  ok(page === null || page in BUILTIN_PAGES, `${what}: the row names a page`);
  const fmts = [...(code === null ? [] : [[id, code]]), [164, "[$€]#,##0.00"]];
  const styles = `<styleSheet>${numFmts(fmts)}<cellXfs count="3">${xf(0)}${xf(id)}${xf(164)}</cellXfs></styleSheet>`;
  const up = await box(await bytesOf(two(["value"], [num("D2", MILLION, 1)], [num("D3", HUNDRED, 2)]), styles));
  eq(marks(up.rows), [mark === null ? NONE : [mark, undefined], ["EUR", undefined]], `${what}: the mark`);
  const { structured, text } = await post(up.rows);
  if (mark === null) {
    eq(["mixed" in structured.summary, structured.summary.total_value], [false, 101000000], `${what}: not mixed, with the total`);
    continue;
  }
  const mixed = { currencies: [mark, "EUR"], assets: 0 };
  eq([structured.summary.mixed, structured.summary.total_value], [mixed, null], `${what}: mixed, with no total`);
  eq([times(card.uploadHtml(), esc(mixedNote(mixed))), times(text, mixedNote(mixed))], [1, 1], `${what}: the line once in the box and once in the answer`);
}

// ---------------- 5: a currency column beside a format (Formula C)
const BY = [
  ["", "[$€]#,##0.00", "EUR"],
  ["British pounds", "[$€]#,##0.00", "EUR"],                // says nothing
  ["GBP", "[$€]#,##0.00", "GBP"],                           // no currency shared: the column
  ["$", "[$CAD]#,##0.00", "CAD"],                           // shared: the smaller set
  ["CAD", '"$"#,##0.00', "CAD"],
];
for (const [column, format, want] of BY) {
  const up = await box(await bytesOf(two(["value", "currency"], [num("D2", MILLION, 1), txt("E2", column)], [num("D3", HUNDRED, 1), txt("E3", column)]), stylesOf(format)));
  eq(up.rows.map((r) => [r.value_currency, moneyMarks(r).value_currency]), [[want, want], [want, want]], `c267 column "${column}" beside ${format}`);
}
// a $ column over CAD and USD formats: mixed. On main the two figures were added: 101000000.
const dollarsApart = await box(await bytesOf(two(["value", "currency"], [num("D2", MILLION, 1), txt("E2", "$")], [num("D3", HUNDRED, 2), txt("E3", "$")]), stylesOf("[$CAD]#,##0.00", "[$USD-409]#,##0.00")));
const apart = (await post(dollarsApart.rows)).structured;
eq([apart.summary.mixed, apart.summary.total_value], [{ currencies: ["CAD", "USD"], assets: 0 }, null], "c267: a $ column over [$CAD] and [$USD] values");

// ---------------- 6: a revenue column with its own format; a format on another column sets nothing
const both = await box(await bytesOf(two(["value", "revenue"], [num("D2", MILLION, 1), num("E2", "500000", 2)], [num("D3", HUNDRED, 1), num("E3", "200000", 1)]), stylesOf("[$€]#,##0.00", '"$"#,##0.00')));
eq(marks(both.rows), [["EUR", "$"], ["EUR", "EUR"]], "c267: each of value and revenue takes its own cell's format");
eq((await post(both.rows)).structured.summary.mixed, { currencies: ["EUR", "$"], assets: 1 }, "c267: one asset has a value and a revenue that no currency fits");
const elsewhere = two(["value"], [num("D2", MILLION)], [num("D3", HUNDRED)]);
elsewhere[1] = [num("A2", "1", 1), num("B2", "51.5049", 1), num("C2", "-0.0195", 1), num("D2", MILLION)];
const other = await box(await bytesOf(elsewhere, stylesOf("[$€]#,##0.00")));
eq([marks(other.rows), other.rows.map((r) => Object.keys(r).sort())], [[NONE, NONE], Array(2).fill(["latitude", "longitude", "name", "value"])], "c267: a format on the name or a coordinate sets nothing");
// a figure that is not read has no mark, whatever its format
const zero = await box(await bytesOf(two(["value"], [num("D2", "0", 1)], [`<c r="D3" s="1"/>`]), stylesOf("[$€]#,##0.00")));
eq([zero.rows.map((r) => moneyMarks(r)), (await post(zero.rows)).structured.assets.map((a) => "value_currency" in a)], [[{}, {}], [false, false]], "c267: 0 and a blank cell have no mark");

// ---------------- 7 and 9: where the styles cannot say, the file is read as on main, with no error. The texts of the rows are
// those of the same sheet with no styles part, in every case.
const texts = (rows) => JSON.stringify(rows);
const broken = async () => {                              // the styles entry marked as deflated, over bytes that are not
  const bytes = (await zip([{ name: "xl/styles.xml", data: new Uint8Array([7, 0, 0, 0]), store: true }, { name: "xl/worksheets/sheet1.xml", data: sheetOf(BOOK1) }])).slice();
  const v = new DataView(bytes.buffer);
  const central = v.getUint32(bytes.length - 6, true);    // the first central record is the styles entry
  v.setUint16(central + 10, 8, true);
  return bytes;
};
const main = await open(await bytesOf(BOOK1, null));
const want = [["name", "latitude", "longitude", "value"], ["A", "51.5049", "-0.0195", MILLION], ["B", "29.7355", "-95.2700", HUNDRED]];
eq([JSON.parse(texts(main)), main.markOf], [want, null], "c267: with no styles part the rows are the cells' texts");
eq(texts(await open(await bytesOf(BOOK1, STYLES))), texts(main), "c267: with styles the texts are the same");
const noMark = [
  ["no styles part", await bytesOf(BOOK1, null)],
  ["a styles part that is not XML", await bytesOf(BOOK1, "not XML at all")],
  ["a styles part cut short", await bytesOf(BOOK1, STYLES.slice(0, STYLES.indexOf("<dxfs")))],
  ["a styles part that cannot be inflated", await broken()],
  ["no cellXfs", await bytesOf(BOOK1, `<styleSheet>${numFmts([[164, "[$€]#,##0.00"]])}<cellStyleXfs>${xf(164)}${xf(164)}${xf(164)}</cellStyleXfs></styleSheet>`)],
  ["no numFmts", await bytesOf(BOOK1, `<styleSheet><cellXfs>${xf(0)}${xf(164)}${xf(165)}</cellXfs></styleSheet>`)],
  ["styles outside the list", await bytesOf(two(["value"], [num("D2", MILLION, 99)], [num("D3", HUNDRED, -1)]), STYLES)],
  ["an id that no numFmt has", await bytesOf(BOOK1, `<styleSheet>${numFmts([[200, "[$€]#,##0.00"]])}<cellXfs>${xf(0)}${xf(164)}${xf(165)}</cellXfs></styleSheet>`)],
];
for (const [what, bytes] of noMark) {
  let up = null;
  try { up = await box(bytes); } catch (e) { ok(false, `c267 ${what}: no error (${e && e.message})`); continue; }
  eq([up.error, marks(up.rows), up.rows.map((r) => r.value)], [null, [NONE, NONE], [MILLION, HUNDRED]], `c267 ${what}: read as on main, with no mark`);
  eq(texts(await open(bytes)), texts(main), `c267 ${what}: the rows' texts are main's`);
}

// ---------------- 8: a figure in a text cell takes no mark from its format; a number cell marked t="n" does
const EURO = stylesOf("[$€]#,##0.00");
const sst = { name: "xl/sharedStrings.xml", data: "<sst><si><t>1000000</t></si><si><t>£1,000</t></si></sst>" };
for (const [what, cell, value, more] of [
  ["a shared string", `<c r="D2" s="1" t="s"><v>0</v></c>`, MILLION, [sst]],
  ["an inline string", txt("D2", MILLION, 1), MILLION, []],
  ["a formula's text", `<c r="D2" s="1" t="str"><f>A1</f><v>1000000</v></c>`, MILLION, []],
  ["true or false", `<c r="D2" s="1" t="b"><v>1</v></c>`, "TRUE", []],
  ["an error", `<c r="D2" s="1" t="e"><v>#N/A</v></c>`, "#N/A", []],
]) {
  const up = await box(await bytesOf(two(["value"], [cell], [num("D3", HUNDRED)]), EURO, more));
  eq([up.rows[0].value, up.rows[0].value_currency], [value, undefined], `c267 ${what} with a [$€] format: no mark from it`);
}
const pound = await box(await bytesOf(two(["value"], [`<c r="D2" s="1" t="s"><v>1</v></c>`], [`<c r="D3" s="1" t="n"><v>100000000</v></c>`]), EURO, [sst]));
eq([pound.rows.map((r) => r.value), pound.rows.map((r) => moneyMarks(r).value_currency)], [["£1,000", HUNDRED], ["£", "EUR"]], "c267: £ typed as text stays £; t=\"n\" is a number cell");

// ---------------- 9: no format text leaves the box: not in the posted body, the answer or the downloads
const zzz = await box(await bytesOf(BOOK1, stylesOf('[$€]#,##0.00" zzz"', '"$"#,##0.00" zzz"')));
eq(marks(zzz.rows), [["EUR", undefined], ["$", undefined]], "c267 zzz: the formats are read");
const full = buildResult(await screenPortfolio(zzz.rows, fakeEnv(), {}), "2026-12-28").full;
const sent = await post(zzz.rows);
const pdf = await PDFDocument.load(await buildPdf({ result: full, image: null, reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: LINKS.pdfFooter }));
const pdfText = pdf.getPages().map((p) => {
  const c = p.node.Contents();
  const streams = c instanceof PDFArray ? c.asArray().map((r) => pdf.context.lookup(r)) : [c];
  const body = streams.map((s) => Buffer.from(decodePDFRawStream(s).decode()).toString("latin1")).join("\n");
  return [...body.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)].map((m) => Buffer.from(m[1], "hex").toString("latin1")).join(" ");
}).join("\n");
const places = [JSON.stringify({ assets: zzz.rows }), JSON.stringify(sent), JSON.stringify(full), toCsv(full, ""), xlsxSheets(full, "").map((s) => s.xml).join(""), pdfText, reportText(full), card.uploadHtml()];
eq([full.summary.mixed, places.map((t) => times(t, "zzz"))], [MIXED, places.map(() => 0)], "c267 zzz: the format's text is in no output");

// ---------------- 10 (condition 12): SR and $ as two marks are stored "$ SR", which reads back as itself
for (const figure of ["SR 1,200 $", "SRs $1,200"]) {
  eq(sumCurrency(figure), "$ SR", `c267 ${figure}: stored as $ SR`);
  eq(sumCurrency(1200, "$ SR"), "$ SR", "c267: $ SR read back is itself");
  const first = (await post([{ name: "A", latitude: 51.5049, longitude: -0.0195, value: figure }])).structured;
  eq([first.assets[0].value_currency, first.summary.mixed, first.summary.total_value], ["$ SR", { currencies: ["$", "SR"], assets: 0 }, null], `c267 ${figure}: mixed by itself`);
  const back = (await post([{ name: "A", latitude: 51.5049, longitude: -0.0195, value: first.assets[0].value, value_currency: first.assets[0].value_currency }])).structured;
  eq([back.assets[0].value_currency, back.summary.mixed], ["$ SR", first.summary.mixed], `c267 ${figure}: and after the round trip`);
}
eq(["SR$ 1,200", "SR $1,200"].map((figure) => sumCurrency(figure)), ["SRD", "SRD"], "c267: SR$ and SR $ stay the Surinamese dollar");
const sumsText = read("src/sums.js").replace(/^export \{[^}]*\};?\s*$/m, "");
const { SUM_TABLE, SUM_ISO } = new Function("Intl", `${sumsText}\nreturn { SUM_TABLE: SUM_TABLE, SUM_ISO: SUM_ISO };`)(Intl);
const names = new Map();                                  // name -> its currencies
for (const [, mark] of SUM_TABLE) names.set(mark.name, mark.codes);
for (const code of SUM_ISO) if (!names.has(code)) names.set(code, [code]);
let walked = 0;
const failed = [];
for (const [a, ca] of names) {
  for (const [b, cb] of names) {
    if (ca.some((c) => cb.includes(c))) continue;
    walked++;
    const stored = sumCurrency(`${a} 1200 ${b}`);
    if (!(stored === `${a} ${b}` || stored === `${b} ${a}`) || sumCurrency(1200, stored) !== stored) failed.push([a, b, stored]);
  }
}
ok(names.size > 150 && walked > 20000, `c267 walk: every two names that share no currency (${names.size} names, ${walked} pairs)`);
eq(failed.slice(0, 10), [], `c267 walk: the text stored for two marks reads back as itself (${failed.length} pairs fail)`);

// ---------------- 11: the hint
const HINT = "In an Excel file, the currency sign or code in the number format of a value or revenue is read too. Where it and the currency column cannot be the same currency, the column counts. " +
  "Some of Excel's own formats are not read: if your sheet shows more than one currency and no line here says so, give the currency of each row in a Currency column.";
const hints = () => times(card.uploadHtml(), `<p class="hint">${HINT}</p>`);
await box(await bytesOf(BOOK1, STYLES));
eq(hints(), 1, "c267 hint: once for a workbook with a value column");
await box(await bytesOf(two(["value", "currency"], [num("D2", MILLION), txt("E2", "GBP")], [num("D3", HUNDRED), txt("E3", "GBP")]), STYLES));
eq([hints(), times(card.uploadHtml(), "Currency comes from <em>currency</em>.")], [1, 1], "c267 hint: and with a currency column, beside the column's hint");
await box(await bytesOf(two(["revenue"], [num("D2", "500000")], [num("D3", "200000")]), STYLES));
eq(hints(), 1, "c267 hint: once for a workbook with a revenue column only");
await box(await bytesOf(two([], [], []), STYLES));
eq(hints(), 0, "c267 hint: none for a workbook with no value or revenue column");
await box(await bytesOf(BOOK1, null));
eq(hints(), 0, "c267 hint: none where no styles were read");
S.upload = {}; card.takeRows(want, "Pasted rows");
eq(hints(), 0, "c267 hint: none for pasted rows");
await box(await bytesOf(BOOK1, STYLES));
card.takeRows(want, "file.csv");                          // the same box, with no fresh S.upload: the workbook's hint goes
eq([hints(), S.upload.rows.length, marks(S.upload.rows)], [0, 2, [NONE, NONE]], "c267 hint: none for a CSV, also one loaded after a workbook");

// ---------------- 12: which records count
for (const flag of ["", ' applyNumberFormat="0"', ' applyNumberFormat="false"', ' applyNumberFormat="1"']) {
  const styles = `<styleSheet>${numFmts([[164, "[$€]#,##0.00"]])}<cellXfs>${xf(0)}${xf(164, flag)}</cellXfs></styleSheet>`;
  const up = await box(await bytesOf(two(["value"], [num("D2", MILLION, 1)], [num("D3", HUNDRED)]), styles));
  eq(marks(up.rows), [["EUR", undefined], NONE], `c267: the format is read with${flag || " no flag"}`);
}
const named = `<styleSheet>${numFmts([[164, "[$€]#,##0.00"]])}<cellStyleXfs>${xf(0)}${xf(164)}</cellStyleXfs><cellXfs>${xf(0, ' xfId="0"')}${xf(0, ' xfId="1"')}</cellXfs></styleSheet>`;
eq(marks((await box(await bytesOf(two(["value"], [num("D2", MILLION, 1)], [num("D3", HUNDRED, 1)]), named))).rows), [NONE, NONE], "c267: the named style's format is not the cell's");
const onlyDxf = `<styleSheet>${numFmts([[164, "[$€]#,##0.00"]])}<cellXfs>${xf(0)}${xf(170)}</cellXfs><dxfs><dxf><numFmt numFmtId="170" formatCode="[$€]#,##0.00"/></dxf></dxfs></styleSheet>`;
eq(marks((await box(await bytesOf(two(["value"], [num("D2", MILLION, 1)], [num("D3", HUNDRED, 1)]), onlyDxf))).rows), [NONE, NONE], "c267: a numFmt inside dxfs is not a number format of the file");

// ---------------- c279, one currency through number 44: every figure of the summary is that of bare numbers
const only44 = `<styleSheet>${numFmts([[44, D44]])}<cellXfs count="2">${xf(0)}${xf(44)}</cellXfs></styleSheet>`;
const dollars44 = (await post((await box(await bytesOf(two(["value"], [num("D2", MILLION, 1)], [num("D3", HUNDRED, 1)]), only44))).rows)).structured;
eq(dollars44.summary, bare.summary, "c279 one currency through number 44: the summary is the bare workbook's");
eq(dollars44.assets.map((a) => a.value_currency), ["$", "$"], "c279 one currency through number 44: each asset carries it");

// ---------------- c279, a currency column beside number 44 (c267's Formula C)
for (const column of ["GBP", "CAD"]) {
  const up = await box(await bytesOf(two(["value", "currency"], [num("D2", MILLION, 1), txt("E2", column)], [num("D3", HUNDRED, 1), txt("E3", column)]), only44));
  eq(up.rows.map((r) => [r.value_currency, moneyMarks(r).value_currency]), [[column, column], [column, column]], `c279 column "${column}" beside number 44`);
}

// ---------------- c279, a broken styles part gives no mark: a missing record or a missing or empty number is not number 0
const euroAt = (ids, records) => `<styleSheet><numFmts>${ids.map((id) => `<numFmt${id} formatCode="[$€]#,##0.00"/>`).join("")}</numFmts><cellXfs>${records}</cellXfs></styleSheet>`;
const zeroBook = (s) => two(["value"], [num("D2", MILLION, s)], [num("D3", HUNDRED, s)]);
for (const [what, rows, styles] of [
  ["a style outside the list, beside a text for number 0", zeroBook(99), euroAt([' numFmtId="0"'], xf(0))],
  ["an xf with no numFmtId, beside a text for number 0", zeroBook(1), euroAt([' numFmtId="0"'], `${xf(0)}<xf/>`)],
  ["a plain cell, beside a numFmt with no numFmtId", zeroBook(), euroAt([""], xf(0))],
  ["an xf with an empty numFmtId", zeroBook(1), euroAt([' numFmtId="0"'], `${xf(0)}${xf("")}`)],
  ["a plain cell, beside a numFmt with an empty numFmtId", zeroBook(), euroAt([' numFmtId=""'], xf(0))],
  // c265: only digits are a number: Number() reads two spaces as 0, and gives NaN, one key, for any two words
  ["a plain cell, beside a numFmt whose numFmtId is two spaces", zeroBook(), euroAt([' numFmtId="  "'], xf(0))],
  ["an xf and a numFmt whose numFmtIds are two different words", zeroBook(1), euroAt([' numFmtId="x"'], `${xf(0)}${xf("y")}`)],
]) eq(marks((await box(await bytesOf(rows, styles))).rows), [NONE, NONE], `c279 ${what}: no mark`);
// number 0 has no rule of its own: a text that the file carries for it is read like any other
eq(marks((await box(await bytesOf(zeroBook(), euroAt([' numFmtId="0"'], xf(0))))).rows), [["EUR", undefined], ["EUR", undefined]], "c279: a text for number 0 is read");

// ---------------- c279, the built card holds the two functions as app.html has them
for (const name of ["readXlsx", "formatMark"]) {
  const cut = fnSrc(name);
  ok(cut.length > 100 && cardHtml.includes(cut), `c279: src/app.generated.js holds ${name} as app.html has it (run build:widget)`);
}
