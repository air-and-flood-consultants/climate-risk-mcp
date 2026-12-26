// c216: three letters are a currency code only when the runtime's ISO 4217 list has them, five marks and 21 names are read,
// a negative value or revenue is no figure, and the portfolio downloads say what was not read. Spec: Climate/specs/c216 (Test
// plan 1 to 10) with the orchestrator's conditions of 24 December 2026. The texts and wants are written out, not built from the
// reader. No stored pin of a whole output (c115): a download with the line is compared with the same download without it.
import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import { PDFDocument, PDFArray, decodePDFRawStream } from "pdf-lib";
import { cleanAssets } from "../../src/input.js";
import { unreadSums, unreadNote } from "../../src/sums.js";
import { screenPortfolio, buildResult } from "../../src/screen.js";
import { toCsv, toXlsx, csvCell } from "../../src/exports.js";
import { buildPdf } from "../../src/report.js";
import { buildZip } from "../../src/zipexport.js";
import { handleApi, serveExport } from "../../src/api.js";
import { Reader } from "../../src/grids.js";
import { REPORT, LINKS } from "../../src/config.js";
import { fakeEnv } from "../env.mjs";
import { ok, eq, sample } from "./check.mjs";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const one = (a) => cleanAssets([{ name: "A", ...a }]).assets[0];
const times = (hay, needle) => hay.split(needle).length - 1;
const codes = Intl.supportedValuesOf("currency");

// ---------------- 1: the table, for value and again for revenue
const M = 1200000;
const TABLE = [
  // multiples and words that are no code (read as the bare number before)
  ["1200 eFt", null], ["1200 bin TL", null], ["1200 mii lei", null], ["12 MFt", null], ["12 mdr kr", null], ["1.5 mjd", null],
  ["1200 thd", null], ["1200 xyz", null], ["Skr 1200", null],
  // the five marks
  ["1 200 000 Ft", M], ["CN¥1,200,000", M], ["SG$1,200,000", M], ["SR 1,200,000", M], ["GH₵1,200,000", M],
  // feet, not forints
  ["1200 ft", null], ["1200 FT", null], ["12 M Ft", null],
  // the 21 names
  ["RMB 1,200,000", M], ["NIS 1,200,000", M], ["NTD 1,200,000", M], ["STG 1,200,000", M], ["CFA 1,200,000", M], ["Dhs 1,200,000", M],
  ["KSh 1,200,000", M], ["TSh 1,200,000", M], ["USh 1,200,000", M], ["NKr 1,200,000", M], ["DKr 1,200,000", M],
  ["1,200,000 yen", M], ["1,200,000 won", M], ["1,200,000 lei", M], ["1,200,000 leu", M], ["1,200,000 lek", M],
  ["GGP 1,200,000", M], ["JEP 1,200,000", M], ["IMP 1,200,000", M], ["SFr 1,200,000", M], ["Afs 1,200,000", M],
  // codes in use that the runtime's list lacks, named in the reader (code review round 0)
  ["CLF 1,200,000", M], ["COU 1,200,000", M], ["MXV 1,200,000", M], ["UYI 1,200,000", M], ["UYW 1,200,000", M],
  ["VED 1,200,000", M], ["BOV 1,200,000", M], ["CHE 1,200,000", M], ["CHW 1,200,000", M], ["USN 1,200,000", M], ["CLF 12,000", 12000],
  // dollar marks that are not codes (code review round 0): only these letters before "$", so a multiple written there stays unread
  ["Can$1,200,000", M], ["CDN$1,200,000", M], ["Mex$1,200,000", M], ["Bds$1,200,000", M], ["Ber$1,200,000", M],
  ["Arg$1,200,000", M], ["Col$1,200,000", M], ["1,200,000 Can$", M], ["12 mdr$", null],
  // more names from the same page as the 21 (code review round 0)
  ["PRs 1,200,000", M], ["NRs 1,200,000", M], ["MRs 1,200,000", M], ["SRs 1,200,000", M], ["Rls 1,200,000", M],
  ["1,200,000 som", M], ["1,200,000 sum", M], ["1,200,000 hrn", M], ["FBu 1,200,000", M], ["FRw 1,200,000", M],
  // named in the CHANGELOG as now giving no figure
  ["AUS$1,200,000", null], ["Shs 1,200,000", null], ["Frs 1,200,000", null], ["CNH 1,200,000", M], ["XAU 1,200", null],
  // codes
  ["1,200,000 SEK", M], ["chf 1'200'000", M],
  // A withdrawn code is read only when the runtime's list holds it. The spec's table has DEM read, on the belief that the list
  // holds every withdrawn code; Node 26's does not hold DEM (build notes, 24 December 2026), so the want follows the list.
  ["DEM 1,200,000", codes.includes("DEM") ? M : null],
  // negative sums
  ["-1200000", null], [-1200000, null], ["-5", null], ["-£5", null], ["£-5", null], ["\u22125", null], [-5, null], ["-1.2e+07", null],
  // a minus sign in an exponent is not a negative sum
  ["1.2e-07", 0.00000012], ["1.2e\u221207", 0.00000012],
  // nothing to count
  ["0", null], ["-0", null], [0, null], ["-", null],
  // still misread: LAK is the Lao kip, a real code
  ["12 lak", 12],
];
for (const field of ["value", "revenue"]) {
  const wrong = TABLE.filter(([t, want]) => one({ [field]: t })[field] !== want).map(([t, want]) => [t, one({ [field]: t })[field], want]);
  eq(wrong, [], `c216 table, ${field}: [text, read, want] for the rows that differ`);
  // every "none" that holds a digit from 1 to 9 is counted and quoted; the others are not counted
  const miscounted = TABLE.filter(([, want]) => want === null).filter(([t]) => {
    const want = /[1-9]/.test(String(t)) ? { count: 1, first: String(t) } : null;
    return JSON.stringify(unreadSums([{ [field]: t }])) !== JSON.stringify(want);
  });
  eq(miscounted, [], `c216 table, ${field}: every figure not read is counted and quoted, and nothing else`);
}

// ---------------- 2: the runtime's list
const REFUSED = ["MIO", "MLN", "MIL", "MLD", "MRD", "MLR", "MLJ", "MIA", "BIO", "BIL", "BLN", "TRN", "TSD", "THS", "TYS", "TIS", "TON", "LAC", "LKH", "CRS",
  "MDS", "PCT", "SQM", "SQF", "PCM", "PCW", "PER", "MTH", "QTR", "DAY", "PSF", "PSM", "TKR", "MKR", "KKR", "MNS", "BNS"];
eq(["USD", "EUR", "GBP", "JPY", "SEK", "HUF", "CNY"].filter((c) => !codes.includes(c)), [], "c216: the runtime's list has the everyday codes");
eq(["EFT", "MFT", "BIN", "MII", "MDR", "MJD", ...REFUSED].filter((c) => codes.includes(c)), [], "c216: it has none of the six multiples and none of the 37 refused triples");
eq(REFUSED.length, 37, "c216: all 37 refused triples are checked");

// Which codes in use (code review round 0), metal and fund codes and unofficial codes this runtime's list lacks, printed at exit.
const ASKED = "CLF COU MXV UYI UYW VED BOV CHE CHW USN XAU XAG XPT XPD XUA XTS XXX XBA XBB XBC XBD BDS CNH CNT KID PRB SLS TVD XCG ZWG SLE XAD".split(" ");
process.on("exit", () => console.log(`c216 for the build notes, Node ${process.version}, not on the runtime's list: ${ASKED.filter((c) => !codes.includes(c)).join(" ")}`));

// ---------------- 3: every code on the list is read
const unreadCodes = codes.flatMap((c) => [c, c.toLowerCase()]).flatMap((c) => [`${c} 1200`, `1200 ${c}`]).filter((t) => one({ value: t }).value !== 1200);
ok(codes.length > 100, `c216: the list is a list (${codes.length} codes)`);
eq(unreadCodes, [], "c216: every code on the list is read, before and after the sum, in capitals and small letters");

// ---------------- 4: a browser with no list keeps the old rule, and never warns about a good code
const sumsText = read("src/sums.js").replace(/^export \{[^}]*\};?\s*$/m, "");
const old = new Function("Intl", `${sumsText}\nreturn { readSum: readSum, unreadSums: unreadSums };`)({});
eq([old.readSum("USD 1200"), old.readSum("1200 MIO"), old.readSum("12 mdr kr"), old.readSum("-5"), old.readSum("1200 ft")], [1200, null, 12, null, null],
  "c216: with no list any three letters not refused are a code; the sign and the feet rules still hold");

// ---------------- 5: the count
eq([unreadSums([{ value: "-5" }]), unreadSums([{ value: -5 }]), unreadSums([{ value: 0, revenue: -0 }, { value: "", revenue: "n/a" }, { value: "-0" }])],
  [{ count: 1, first: "-5" }, { count: 1, first: "-5" }, null], "c216: a negative sum is counted as a text and as a number; 0, -0, blank and n/a are not");
const TAIL = " in full and above zero, like 12000000 or 1,200,000.50, and give revenue for a full year.";
eq(unreadNote({ count: 1, first: "12 mdr kr" }), `1 money figure could not be read and is left out: "12 mdr kr". Write it${TAIL}`, "c216 worked example A: the line");

// ---------------- 6: worked example B, a negative value and a negative revenue among the 12 sample assets
const { rows: sampleRows, res } = await sample();
const full = res.full;
const screen = async (list) => buildResult(await screenPortfolio(list, fakeEnv(), {}), "2026-12-03");
const withP04 = (patch) => screen(sampleRows.map((r) => (r.ref === "P04" ? { ...r, ...patch } : r)));
const lost = (await withP04({ value: -140000000 })).full, p04 = lost.assets.find((a) => a.ref === "P04");
eq([lost.summary.total_value, p04.value, lost.unread], [340000000, null, { count: 1, first: "-140000000" }], "c216 worked example B: the total, P04's value and the count");
ok(Object.values(p04.risk.per).every((k) => k.eal == null && k.annual_loss === k.disruption && k.disruption > 0), "c216: P04's annual loss is its disruption only");
const noRevenue = (await withP04({ revenue: -90000000 })).full, q04 = noRevenue.assets.find((a) => a.ref === "P04");
eq([noRevenue.summary.total_revenue, q04.revenue, noRevenue.unread], [49300000, null, { count: 1, first: "-90000000" }], "c216: and with P04's revenue negative instead");

// ---------------- 7: the downloads carry the line once, and nothing else changes
const UNREAD = { count: 1, first: "12 mdr kr" };
const NOTE = unreadNote(UNREAD);
const said = { ...full, unread: UNREAD };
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
// A sheet's rows without their numbers: the height and each cell's text or number.
const sheetRows = (xml) => [...xml.matchAll(/<row r="\d+"([^>]*)>([\s\S]*?)<\/row>/g)].map((m) => [m[1].match(/ ht="([^"]+)"/)?.[1] ?? null,
  [...m[2].matchAll(/<c r="[A-Z]+\d+"[^>]*?(?:\/>|>([\s\S]*?)<\/c>)/g)].map((c) => plain((c[1] || "").match(/<(?:v|t)[^>]*>([\s\S]*?)<\/(?:v|t)>/)?.[1] ?? ""))]);

const [csvPlain, csvSaid] = [toCsv(full, LINKS.exportFooter), toCsv(said, LINKS.exportFooter)];
eq([times(csvSaid, "could not be read"), times(csvPlain, "could not be read")], [1, 0], "c216 CSV: the line once, and none when nothing is unread");
ok(csvSaid.includes(`\r\n\r\n${csvCell(NOTE)}\r\n"Indicative physical climate risk screening`), "c216 CSV: in a row of its own between the empty row and the closing text");
ok(csvSaid.replace(`${csvCell(NOTE)}\r\n`, "") === csvPlain, "c216 CSV: without that row it is the sample's CSV, byte for byte");

const [bookPlain, bookSaid] = [unzip(await toXlsx(full, LINKS.exportFooter)), unzip(await toXlsx(said, LINKS.exportFooter))];
const [sumPlain, sumSaid] = [sheetRows(bookPlain["xl/worksheets/sheet1.xml"].toString("utf8")), sheetRows(bookSaid["xl/worksheets/sheet1.xml"].toString("utf8"))];
const at = sumSaid.findIndex((r) => r[1][0] === NOTE);
ok(at > 0 && sumSaid[at - 1][1][0].startsWith("Damage and disruption are expected annual figures"), "c216 Excel: a paragraph on Summary straight under the basis note");
eq(sumSaid.filter((_, i) => i !== at), sumPlain, "c216 Excel: without that row, Summary is the sample's");
eq(Object.keys(bookSaid).filter((f) => f !== "xl/worksheets/sheet1.xml" && !bookSaid[f].equals(bookPlain[f] ?? Buffer.alloc(0))), [], "c216 Excel: no other part of the workbook changes");
eq(Object.values(bookPlain).filter((b) => b.toString("utf8").includes("could not be read")).length, 0, "c216 Excel: no line anywhere when nothing is unread");

// Each page of a PDF as the strings it draws, each with where it starts.
const pdfOf = async (result, image = null) => {
  const doc = await PDFDocument.load(await buildPdf({ result, image, reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: LINKS.pdfFooter }));
  return doc.getPages().map((p) => {
    const c = p.node.Contents();
    const streams = c instanceof PDFArray ? c.asArray().map((r) => doc.context.lookup(r)) : [c];
    const body = streams.map((s) => Buffer.from(decodePDFRawStream(s).decode()).toString("latin1")).join("\n");
    return [...body.matchAll(/1 0 0 1 (-?[\d.]+) (-?[\d.]+) Tm\s*<([0-9A-Fa-f]+)>\s*Tj/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]), s: Buffer.from(m[3], "hex").toString("latin1") }));
  });
};
const joined = (page) => page.map((q) => q.s).join(" ");
const [pdfPlain, pdfSaid] = [await pdfOf(full), await pdfOf(said)];
eq([times(joined(pdfSaid[0]), NOTE), times(pdfSaid.map(joined).join(" "), "could not be read"), times(pdfPlain.map(joined).join(" "), "could not be read")], [1, 1, 0],
  "c216 PDF: the line once, on page 1, and none when nothing is unread");

// a budget with no room for maps, so the ZIP is quick: the report files, the charts, the index and the README are in it
const readmeOf = async (result) => {
  const made = await buildZip({ result, reader: new Reader(fakeEnv()), image: null, reportId: "TESTTESTTESTTEST", info: REPORT, links: LINKS, budget: 128 * 1024 });
  const files = unzip(made.bytes);
  return files[Object.keys(files).find((f) => f.endsWith("/README.txt"))].toString("utf8");
};
const [readmePlain, readmeSaid] = [await readmeOf(full), await readmeOf(said)];
eq([times(readmeSaid, NOTE), times(readmePlain, "could not be read")], [1, 0], "c216 ZIP README: the line once, and none when nothing is unread");
ok(readmeSaid.replace(`${NOTE}\r\n`, "") === readmePlain, "c216 ZIP README: without that line it is the sample's");

// ---------------- 8: page 1 of the PDF with the note: nothing below the page's foot, and c127's cut line still tells the truth
const F = "ssp585_2050";
const CUT = /^(\d+) of the (\d+) most exposed shown; every asset is in the Assets and scores table$/;
// A JPEG that is only a header (8 bit, 1200 x 600, one channel): page 1 is laid out as it is with the card's map.
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x02, 0x58, 0x04, 0xb0, 0x01, 0x01, 0x11, 0x00, 0xff, 0xd9]);
const worst = full.assets.filter((a) => a.overall).sort((a, b) => b.overall[F].score - a.overall[F].score || (b.risk.per[F].ead_pct - a.risk.per[F].ead_pct)).slice(0, 8);
const NOTES = {
  none: null,
  short: UNREAD,
  longest: { count: 500, first: "W".repeat(30) },
};
const rowsShown = [];
for (const [picture, image] of [["no picture", null], ["a picture", JPEG]]) {
  const pages = {};
  for (const [name, unread] of Object.entries(NOTES)) {
    const all = await pdfOf(unread ? { ...full, unread } : full, image), p1 = all[0];
    pages[name] = all.length;
    const shown = worst.filter((a) => p1.some((q) => q.s.startsWith(a.name.slice(0, 12)))).length;
    const cuts = p1.map((q) => q.s.match(CUT)).filter(Boolean);
    eq(cuts.map((m) => [Number(m[1]), Number(m[2])]), shown < worst.length ? [[shown, worst.length]] : [], `c216 PDF, ${picture}, ${name} note: the cut line tells the truth`);
    // the footer is drawn at 18 points and its link reaches 26
    eq(p1.filter((q) => q.y < 30 && !q.s.startsWith("Indicative screening by")).map((q) => q.s), [], `c216 PDF, ${picture}, ${name} note: nothing below the page's foot`);
    if (unread) eq(times(joined(p1), unreadNote(unread)), 1, `c216 PDF, ${picture}, ${name} note: the whole line is on page 1, however it wraps`);
    rowsShown.push(`${picture}, ${name === "none" ? "no" : name} note: ${shown} of ${worst.length}`);
  }
  eq([pages.short, pages.longest], [pages.none, pages.none], `c216 PDF, ${picture}: the note adds no page`);
}
// the fleet's test runner shows only the end of the output, so the figures for the build notes are printed at exit
process.on("exit", () => console.log(`c216 for the build notes, rows of "Most exposed assets": ${rowsShown.join("; ")}`));

// ---------------- 9: /api/export checks the card's count
const env = fakeEnv();
const asBody = (a) => ({ ref: a.ref, name: a.name, address: a.address, city: a.city, country: a.country, type: a.type, value: a.value, revenue: a.revenue, location: a.location, problem: a.problem });
const P02 = asBody(full.assets.find((a) => a.ref === "P02"));
const download = async (body) => {
  const r = await handleApi("/api/export", new Request("https://x/api/export", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ format: "csv", assets: [P02], ...body }) }), env, "https://x");
  const j = await r.json();
  if (!j.url) return { status: r.status, bytes: new Uint8Array(0) };
  const [, id, ext] = j.url.match(/\/export\/([^.]+)\.(\w+)$/);
  return { status: r.status, bytes: new Uint8Array(await (await serveExport(id, ext, env)).arrayBuffer()) };
};
const text = (d) => Buffer.from(d.bytes).toString("utf8").replace(/^\ufeff/, "");
function parseCsv(s) {                                   // CRLF as toCsv writes it; "" inside quotes
  const rows = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (ch !== "\r") cell += ch;
  }
  return rows;
}
const base = text(await download({}));
ok(base.length > 500 && !base.includes("could not be read"), "c216 route: a download with no count has no line");
for (const count of [1, 500]) {
  const got = text(await download({ unread: { count, first: "12 mdr kr" } }));
  eq(times(got, csvCell(unreadNote({ count, first: "12 mdr kr" }))), 1, `c216 route: a count of ${count} reaches the CSV`);
}
for (const [what, unread] of [["a count of 0", { count: 0, first: "a" }], ["a count of 501", { count: 501, first: "a" }], ["a count of 1.5", { count: 1.5, first: "a" }],
  ["a count that is a text", { count: "3", first: "a" }], ["a blank first", { count: 1, first: " \n " }], ["no first", { count: 1 }], ["a first that is no text", { count: 1, first: 5 }],
  ["a text", "x"], ["null", null]]) {
  const got = await download({ unread });
  ok(got.status === 200 && text(got) === base, `c216 route: ${what} is ignored and the file is made as before`);
}
const cut = text(await download({ unread: { count: 1, first: "9".repeat(100) } }));
ok(cut.includes(`""${"9".repeat(30)}""`) && !cut.includes("9".repeat(31)), "c216 route: a first of 100 characters is cut to 30");
const rows0 = parseCsv(base);
for (const [what, first, quoted] of [["a formula", "=1+1", "=1+1"], ["a quote, a comma and a line break", 'a"b,c\r\n=d', 'a"b,c =d']]) {
  const rows = parseCsv(text(await download({ unread: { count: 1, first } })));
  const mine = rows.filter((r) => r.some((c) => c.includes("could not be read")));
  eq(mine, [[unreadNote({ count: 1, first: quoted })]], `c216 route, ${what}: the line is one cell, in a row of its own`);
  ok(mine[0]?.[0].startsWith("1 money figure"), `c216 route, ${what}: the cell begins with the count, so no spreadsheet reads it as a formula`);
  eq(rows.filter((r) => r !== mine[0]), rows0, `c216 route, ${what}: every other row and column is as without it`);
}
const sent = text(await download({ assets: [{ ...P02, value: "12 mdr kr" }], unread: { count: 7, first: "other" } }));
eq([times(sent, csvCell(NOTE)), sent.includes("other")], [1, false], "c216 route: a text sent straight to the route is counted by the server itself");
// the other three formats
const sheet1 = unzip((await download({ format: "xlsx", unread: UNREAD })).bytes)["xl/worksheets/sheet1.xml"].toString("utf8");
eq(times(plain(sheet1), NOTE), 1, "c216 route: the count reaches the workbook");
const pdfBytes = (await download({ format: "pdf", unread: UNREAD })).bytes;
const pdfDoc = await PDFDocument.load(pdfBytes), page1 = pdfDoc.getPages()[0].node.Contents();
const body1 = (page1 instanceof PDFArray ? page1.asArray().map((r) => pdfDoc.context.lookup(r)) : [page1]).map((s) => Buffer.from(decodePDFRawStream(s).decode()).toString("latin1")).join("\n");
eq(times([...body1.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)].map((m) => Buffer.from(m[1], "hex").toString("latin1")).join(" "), NOTE), 1, "c216 route: the count reaches the PDF");
const zipped = unzip((await download({ format: "zip", unread: UNREAD })).bytes);
eq(times(zipped[Object.keys(zipped).find((f) => f.endsWith("/README.txt"))]?.toString("utf8") ?? "", NOTE), 1, "c216 route: and the ZIP's README");

// ---------------- 10: the card sends the count with a download. exportAs is cut out of src/app.html.
const app = read("src/app.html");
const exportSrc = (app.match(/^  function exportAs\([^]*?^  \}$/m) || [""])[0];
const click = async (result, during = () => {}) => {
  const S = { exp: { busy: null, url: {}, status: "", error: false }, result }, bodies = {};
  const exportAs = new Function("S", "renderResult", "captureMap", "api", "host", "MIME", `${exportSrc}\nreturn exportAs;`)(S, () => {},
    () => { during(S); return Promise.resolve(null); }, (path, body) => { bodies[body.format] = body; return Promise.resolve({ url: "u", filename: "f" }); }, { download: () => {} }, {});
  for (const fmt of ["csv", "xlsx", "pdf", "zip"]) { S.result = result; exportAs(fmt); await new Promise((r) => setTimeout(r, 5)); }
  return bodies;
};
const asset = { ...P02 };
const withCount = await click({ assets: [asset], unread: UNREAD });
eq(["csv", "xlsx", "pdf", "zip"].map((f) => withCount[f]?.unread), [UNREAD, UNREAD, UNREAD, UNREAD], "c216 card: the count is sent with all four downloads");
const without = await click({ assets: [asset] });
eq(["csv", "xlsx", "pdf", "zip"].map((f) => !!without[f] && !("unread" in without[f])), [true, true, true, true], "c216 card: and the key is left out when there is none");
const meanwhile = await click({ assets: [asset], unread: UNREAD }, (S) => { S.result = { assets: [], unread: { count: 9, first: "new" } }; });
eq([meanwhile.pdf?.unread, meanwhile.zip?.unread], [UNREAD, UNREAD], "c216 card: a new screening during the map capture does not put its count on the old list");
