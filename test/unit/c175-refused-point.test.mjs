// c175: the point of an asset that was not scored is kept in refused_point and given beside the reason in both text summaries,
// the card, the CSV and the "Not located" sheet; and a download no longer looks up, and then scores, an asset the card refused.
import { PDFDocument, PDFArray, StandardFonts, decodePDFRawStream } from "pdf-lib";
import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import { handleApi, serveExport } from "../../src/api.js";
import { NOMINATIM, problemText } from "../../src/geocode.js";
import { screenPortfolio, buildResult } from "../../src/screen.js";
import { reportText } from "../../src/text.js";
import { toCsv, toXlsx } from "../../src/exports.js";
import { buildPdf } from "../../src/report.js";
import { Reader, GRIDS } from "../../src/grids.js";
import { REPORT, LINKS } from "../../src/config.js";
import { fakeEnv } from "../env.mjs";
import { ok, eq, sample } from "./check.mjs";

const SEA = "Check the coordinates (swapped, or a minus sign missing?): this point is at sea, or on an island too small for the climate data, so it couldn't be scored.";
const BAD = "Check the coordinates (swapped, or in metres?): latitude runs from -90 to 90 and longitude from -180 to 360, and 0, 0 is taken as blank.";
const NONE = "No address or coordinates";
const NOT_FOUND = "Address not found. Check it, or add latitude and longitude.";
const NO_ANSWER = "The address search didn't respond. Try again, or add latitude and longitude.";
const read = (lat, lon) => `Coordinates read: latitude ${lat}, longitude ${lon}.`;
const unusable = (lat, lon) => `Coordinates read, not usable: latitude ${lat}, longitude ${lon}.`;
const found = (lat, lon) => `Point found from the address: latitude ${lat}, longitude ${lon}.`;

const env = fakeEnv();
const { res: sampled, rows: sampleRows } = await sample();
const P01 = sampleRows[0];
const reader = new Reader(env);
const hasTile = async (lat, lon) => {
  const { r, c } = Reader.cell(GRIDS.clim, lat, lon);
  return !!(await reader.tile("clim", Math.floor(r / GRIDS.clim.tile), Math.floor(c / GRIDS.clim.tile)));
};

// ---------------------------------------------------------------- the address search, stubbed
// The recorded answers, one made one (a town at 56, 3) and one query that the search fails on.
const fixtures = JSON.parse(readFileSync(new URL("../fixtures/nominatim.json", import.meta.url), "utf8"));
fixtures["Sea Place|"] = [{ lat: "56", lon: "3", category: "place", type: "city", addresstype: "city", place_rank: 16, importance: 0.5, name: "Sea Place", display_name: "Sea Place", address: {} }];
async function withFetch(answer, run) {
  const realFetch = globalThis.fetch, gap = NOMINATIM.gapMs, asked = [];
  globalThis.fetch = async (url) => {
    const u = new URL(String(url));
    const key = `${u.searchParams.get("q")}|${u.searchParams.get("countrycodes") || ""}`;
    asked.push(key);
    return answer(key);
  };
  NOMINATIM.gapMs = 0;
  try {
    return await run(asked);
  } finally {
    globalThis.fetch = realFetch;
    NOMINATIM.gapMs = gap;
  }
}
const answers = (failing = []) => (key) => (failing.includes(key)
  ? new Response("", { status: 500 })
  : new Response(JSON.stringify(fixtures[key] || []), { headers: { "content-type": "application/json" } }));
const refuseAll = () => { throw new Error("no search may be made"); };
const screen = async (rows, failing) => withFetch(answers(failing), async () => buildResult(await screenPortfolio(rows, env, {}), "2026-12-24"));
const at = (latitude, longitude, more = {}) => ({ name: `at ${latitude} ${longitude}`, latitude, longitude, ...more });

// ---------------------------------------------------------------- test 1: the field
{
  const { full } = await screen([at(56, 3), at(28.75, -154.75), at(30, -40), at(56, 363.5), at(30, 320), at("56", "3")]);
  eq(full.assets.map((a) => [a.refused_point, a.location]), [
    [{ latitude: 56, longitude: 3, precision: "coordinates" }, null],
    [{ latitude: 28.75, longitude: -154.75, precision: "coordinates" }, null],
    [{ latitude: 30, longitude: -40, precision: "coordinates" }, null],
    [{ latitude: 56, longitude: 363.5, precision: null }, null],
    [{ latitude: 30, longitude: -40, precision: "coordinates" }, null],
    [{ latitude: 56, longitude: 3, precision: "coordinates" }, null],
  ], "c175 field: refused at sea keeps the point used; 363.5 is out of range (null precision); 320 is -40; a string is a number");
  eq(full.assets.map((a) => a.problem), [SEA, SEA, SEA, BAD, SEA, SEA], "c175 field: the sea reason is unchanged, and out of range has its own");
}

// ---------------------------------------------------------------- test 2: two numbers that cannot be a point
{
  const { full } = await screen([at(121.0244, 14.5547), at(0, 0), at(180000, 530000), { name: "latitude only", latitude: 51.5 }, { name: "text", latitude: "north", longitude: "east" }]);
  eq(full.assets.slice(0, 3).map((a) => [a.problem, a.refused_point]), [
    [BAD, { latitude: 121.0244, longitude: 14.5547, precision: null }],
    [BAD, { latitude: 0, longitude: 0, precision: null }],
    [BAD, { latitude: 180000, longitude: 530000, precision: null }],
  ], "c175 unusable: the reason asks about swapped or metres, and the numbers are as given");
  eq(full.assets.slice(3).map((a) => [a.problem, "refused_point" in a]), [[NONE, false], [NONE, false]], "c175 unusable: one number alone, or text, is as before and has no field");
}

// ---------------------------------------------------------------- test 3: with the address search
{
  const bad = { latitude: 121.0244, longitude: 14.5547 };
  const { full } = await screen([{ name: "placed by address", address: "Rotterdam", ...bad }, { name: "not found", address: "12 Nowhere Street", ...bad },
    { name: "search down", address: "Manila", ...bad }, { name: "Sea Place", address: "Sea Place" }], ["Manila|"]);
  const [placed, lost, down, seaPlace] = full.assets;
  eq([placed.location?.precision, placed.problem, "refused_point" in placed], ["city centre", null, false], "c175 search: an asset placed by its address has no field");
  eq([[lost.problem, lost.refused_point], [down.problem, down.refused_point]], [[NOT_FOUND, { ...bad, precision: null }], [NO_ANSWER, { ...bad, precision: null }]],
    "c175 search: the search's own reason stays, with the numbers kept");
  eq([seaPlace.problem, seaPlace.refused_point, seaPlace.location], [SEA, { latitude: 56, longitude: 3, precision: "city centre" }, null], "c175 search: a point the search gave at sea keeps its precision");
  eq(problemText(seaPlace), `${SEA} ${found(56, 3)}`, "c175 search: example C's sentence");
}

// ---------------------------------------------------------------- test 4: the outputs
// The rows of a worksheet that has `head`, as six cells each ("" for none).
function unzip(bytes) {
  const b = Buffer.from(bytes), files = new Map();
  for (let p = 0; p + 4 <= b.length && b.readUInt32LE(p) === 0x04034b50;) {
    const method = b.readUInt16LE(p + 8), size = b.readUInt32LE(p + 18), n = b.readUInt16LE(p + 26), x = b.readUInt16LE(p + 28);
    const data = b.subarray(p + 30 + n + x, p + 30 + n + x + size);
    files.set(b.subarray(p + 30, p + 30 + n).toString("utf8"), method ? inflateRawSync(data) : data);
    p += 30 + n + x + size;
  }
  return files;
}
const sheets = (xlsx) => [...unzip(xlsx)].filter(([n]) => n.startsWith("xl/worksheets/")).map(([, d]) => d.toString("utf8"));
const unxml = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
function notLocated(xlsx) {
  const xml = sheets(xlsx).find((t) => t.includes(">Address given<")) || "";
  return [...xml.matchAll(/<row [^>]*>([^]*?)<\/row>/g)].map((m) => {
    const cells = {};
    for (const c of m[1].matchAll(/<c r="([A-Z]+)\d+"[^>]*?(?:\/>|>([^]*?)<\/c>)/g)) cells[c[1]] = unxml((c[2]?.match(/<(?:v|t)\b[^>]*>([^<]*)</) || [])[1] || "");
    return ["A", "B", "C", "D", "E", "F", "G"].map((k) => cells[k] ?? "");
  });
}
function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  const s = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) { if (ch !== '"') cell += ch; else if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (ch !== "\r") cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
// One row of the CSV for each asset (the first view of a scored one): [Latitude, Longitude, Located from, Overall score, Notes]
function csvRows(text) {
  const [head, ...rows] = parseCsv(text);
  const col = (name) => head.indexOf(name);
  const out = {};
  for (const r of rows) out[r[col("Asset")]] ??= ["Latitude", "Longitude", "Located from", "Overall score", "Notes"].map((n) => r[col(n)]);
  return out;
}
const count = (text, part) => text.split(part).length - 1;

const exampleA = { ...P01, name: "A swapped", latitude: +P01.longitude, longitude: +P01.latitude };
const HAS_A = await hasTile(exampleA.latitude, exampleA.longitude);
if (!HAS_A) console.log("     c175: not checked, no climate tile in this run: example A (P01 with its columns swapped)");
{
  const rows = [...(HAS_A ? [exampleA] : []), { name: "B", latitude: 121.0244, longitude: 14.5547 }, { name: "Sea Place", address: "Sea Place" }, { name: "D", latitude: 56, longitude: 3 }, { name: "Nowhere" }];
  const res = await screen(rows), full = res.full;
  const sentences = {
    ...(HAS_A && { "A swapped": `${SEA} ${read(-0.0195, 51.5049)}` }),
    B: `${BAD} ${unusable(121.0244, 14.5547)}`,
    "Sea Place": `${SEA} ${found(56, 3)}`,
    D: `${SEA} ${read(56, 3)}`,
  };
  const report = reportText(full);
  for (const [name, sentence] of Object.entries(sentences)) {
    eq([count(res.text, `${name} (${sentence})`), count(res.text, sentence), count(report, `- ${name}: ${sentence}`), count(report, sentence)], [1, 1, 1, 1],
      `c175 outputs: ${name} has its sentence once in the summary and once in the report`);
    ok(!sentence.includes("\u2014"), `c175 outputs: no em dash in ${name}'s sentence`);
  }
  eq([count(res.text, "Nowhere ("), res.text.includes(`Nowhere (${NONE})`), report.includes(`- Nowhere: ${NONE}\n`) || report.endsWith(`- Nowhere: ${NONE}`)], [1, true, true], "c175 outputs: no known point, the reason alone");

  const csv = csvRows(toCsv(full, LINKS.exportFooter));
  const cells = {
    ...(HAS_A && { "A swapped": ["-0.0195", "51.5049", "coordinates (refused)", "", SEA] }),
    B: ["121.0244", "14.5547", "coordinates (not usable)", "", BAD],
    "Sea Place": ["56", "3", "city centre (refused)", "", SEA],
    D: ["56", "3", "coordinates (refused)", "", SEA],
    Nowhere: ["", "", "", "", NONE],
  };
  for (const [name, want] of Object.entries(cells)) eq(csv[name], want, `c175 CSV: ${name}`);

  const sheet = notLocated(await toXlsx(full, LINKS.exportFooter));
  eq(sheet[0], ["Asset", "Address given", "Problem", "Latitude read", "Longitude read", "Read from", ""], "c175 sheet: six headers, the first three as before");
  eq(sheet.slice(1), full.assets.map((a) => [a.name, a.address || "", a.problem, ...cells[a.name].slice(0, 3), ""]), "c175 sheet: the point as in the CSV, three blanks where none is known");
}

// ---------------------------------------------------------------- test 5: the card
const cardSrc = readFileSync(new URL("../../src/app.html", import.meta.url), "utf8");
const fnSrc = (name) => (cardSrc.match(new RegExp(`^  function ${name}\\(.*\\}$`, "m")) || cardSrc.match(new RegExp(`^  function ${name}\\([^]*?^  \\}$`, "m")) || [""])[0];
const CARD_FNS = ["esc", "whyNot", "chip", "chipLabel", "horizon", "scenLabel", "fmtN", "fmtP", "fmtD", "hz", "sortedAssets", "tableHtml", "detailHtml", "hazardPdfLine", "aboutHtml"];
eq(CARD_FNS.filter((n) => !fnSrc(n)), [], "c175 card: the functions under test were found in app.html");
const escaped = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
// the card's own row, panel and "Not located" box for one full result
function card(full) {
  const S = { result: full, horizon: "ssp245_2050", fam: "ssp", scen: { ssp: "245", rcp: "45" }, view: "scores", sort: { key: "overall", dir: -1 }, sel: null, hp: { busy: null, status: "", error: false, url: {}, last: null, key: null } };
  const CFG = { bands: full.bands, hazards: full.hazards, horizons: full.horizons, years: full.years, scenarios: full.scenarios, families: full.families };
  const fns = new Function("S", "CFG", "BANDS", "HZ", "MONEY", `${CARD_FNS.map(fnSrc).join("\n")}\nreturn { whyNot, tableHtml, detailHtml, aboutHtml };`)(S, CFG, [null, ...full.bands], full.hazards, full.money_hazards);
  return {
    whyNot: fns.whyNot,
    row: (a) => (fns.tableHtml().match(new RegExp(`<tr data-asset="${a.i}"[^]*?</tr>`)) || [""])[0],
    panel: (a) => { S.sel = a.i; return fns.detailHtml(); },
    box: () => (fns.aboutHtml().match(/<ul class="problems">[^]*?<\/ul>/) || [""])[0],
  };
}
// the browser check's four rows
const FOUR = [P01, { name: "P01 swapped", city: P01.city, country: P01.country, latitude: +P01.longitude, longitude: +P01.latitude, value: P01.value },
  { name: "B", latitude: 121.0244, longitude: 14.5547 }, { name: "Nowhere" }];
{
  const { full } = await screen(FOUR);
  const [given, swapped, b, nowhere] = full.assets;
  const c = card(full), box = c.box();
  eq([full.assets.filter((a) => a.location).length, full.assets.filter((a) => a.overall).length, !!given.location], [1, 1, true], "c175 card: one located asset, so one marker");
  const want = { [swapped.name]: `${SEA} ${read(-0.0195, 51.5049)}`, [b.name]: `${BAD} ${unusable(121.0244, 14.5547)}`, [nowhere.name]: NONE };
  for (const a of [swapped, b, nowhere]) {
    ok(c.row(a).includes(`<small>${escaped(want[a.name])}</small>`), `c175 card: the row of ${a.name} has its sentence: ${c.row(a).slice(0, 300)}`);
    ok(c.panel(a).includes(`<p>${escaped(want[a.name])}</p>`), `c175 card: the panel of ${a.name} has its sentence`);
    ok(box.includes(`<li><strong>${escaped(a.name)}:</strong> ${escaped(want[a.name])}</li>`), `c175 card: the "Not located" box has ${a.name}'s sentence`);
  }
  ok(!c.row(nowhere).includes("latitude ") && !c.panel(nowhere).includes("Coordinates read"), "c175 card: an asset with no known point has the reason alone");

  // whyNot is problemText, and a name or reason with markup is escaped
  const points = [null, { latitude: 56, longitude: 3, precision: "coordinates" }, { latitude: 121.0244, longitude: 14.5547, precision: null }, { latitude: -33.5, longitude: 151, precision: "town centre" }];
  eq(points.map((p) => c.whyNot({ problem: SEA, refused_point: p })), points.map((p) => problemText({ problem: SEA, refused_point: p })), "c175 card: whyNot equals problemText for the three leads and for no field");
  const nasty = { i: 1, name: "<b>name</b>", problem: "<b>reason</b>", overall: null, refused_point: { latitude: 56, longitude: 3, precision: "coordinates" } };
  const n = card({ ...full, assets: [nasty] });
  for (const [where, html] of [["row", n.row(nasty)], ["panel", n.panel(nasty)], ["box", n.box()]]) {
    ok(!html.includes("<b>") && html.includes("&lt;b&gt;name") && html.includes("&lt;b&gt;reason"), `c175 card: the ${where} escapes the name and the reason`);
  }
}

// What the card sends for a full result: its own exportAs, with the server stood in.
async function cardSends(full) {
  let body = null;
  const exportAs = new Function("S", "renderResult", "captureMap", "api", "host", "MIME", `${fnSrc("exportAs")}\nreturn exportAs;`)(
    { exp: { busy: null, url: {}, status: "", error: false }, result: full }, () => {}, () => Promise.resolve(null),
    (path, b) => { body = JSON.parse(JSON.stringify(b)); return Promise.resolve({ url: "u", filename: "f" }); }, { download: () => {} }, {});
  exportAs("csv");
  await new Promise((r) => setTimeout(r, 5));
  return body.assets;
}

// ---------------------------------------------------------------- test 6: the round trip through /api/export
const post = (body) => handleApi("/api/export", new Request("https://x/api/export", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), env, "https://x");
const download = async (reply, fmt) => new Uint8Array(await (await serveExport(reply.url.match(/\/export\/([^.]+)\./)[1], fmt, env)).arrayBuffer());
const exported = async (assets, fmt = "csv") => download(await (await post({ format: fmt, assets })).json(), fmt);
const text = (bytes) => new TextDecoder().decode(bytes);
{
  const four = [P01, { name: "North Sea", city: "Rotterdam", latitude: 56, longitude: 3, value: 22000000 }, { name: "B", city: "Manila", latitude: 121.0244, longitude: 14.5547, value: 14000000 },
    { name: "Unfound", address: "12 Nowhere Street", value: 30000000 }];   // no town, so it stays a row that is not found (c231)
  const { full } = await screen(four, ["Manila|"]);
  const sent = await cardSends(full);
  eq(sent.map((a) => [a.location?.precision ?? null, a.refused_point ?? null, "refused_point" in a]), [
    ["coordinates", null, false], [null, { latitude: 56, longitude: 3, precision: "coordinates" }, true],
    [null, { latitude: 121.0244, longitude: 14.5547, precision: null }, true], [null, null, false],
  ], "c175 card: exportAs sends the field where there is one");
  const reasons = [SEA, NO_ANSWER, NOT_FOUND];
  eq(sent.slice(1).map((a) => a.problem), reasons, "c175 round trip: the reasons the card holds");

  await withFetch(refuseAll, async (asked) => {
    const rows = csvRows(text(await exported(sent)));
    eq([rows["North Sea"], rows.B, rows.Unfound], [
      ["56", "3", "coordinates (refused)", "", SEA], ["121.0244", "14.5547", "coordinates (not usable)", "", NO_ANSWER], ["", "", "", "", NOT_FOUND],
    ], "c175 round trip, CSV: the three stay unlocated with the reasons sent and the points known");
    // the footer lines are rows too: they have no Overall score cell at all
    eq([Object.values(rows).filter((r) => r[3]).length, rows[P01.name]?.[2]], [1, "coordinates"], "c175 round trip: one asset is located");

    const xlsx = await exported(sent, "xlsx");
    const checkBook = (book, what) => {
      eq(notLocated(book).slice(1).map((r) => [r[0], r[2], r[3], r[4], r[5]]), [
        ["North Sea", SEA, "56", "3", "coordinates (refused)"], ["B", NO_ANSWER, "121.0244", "14.5547", "coordinates (not usable)"], ["Unfound", NOT_FOUND, "", "", ""],
      ], `c175 round trip, ${what}: the "Not located" sheet`);
      eq(notLocated(book).slice(1).map((r) => r[1]), ["", "", "12 Nowhere Street"], `c175 round trip, ${what}: the address sent is put back`);
      ok(sheets(book).some((t) => t.includes("4 assets, 1 located \u00b7 total value 85,000,000")), `c175 round trip, ${what}: the total value is P01's alone`);
    };
    checkBook(xlsx, "Excel");

    const zip = unzip(await exported(sent, "zip"));
    const inZip = (ext) => [...zip].find(([n]) => n.includes("/report/") && n.endsWith(ext))[1];
    eq(csvRows(text(inZip(".csv"))), rows, "c175 round trip, ZIP: its CSV is the same");
    checkBook(inZip(".xlsx"), "ZIP's Excel");
    eq(asked, [], "c175 round trip: no address search is made");

    // a location that was sent keeps its precision
    const named = [{ ...sent[0], location: { ...sent[0].location, precision: "city centre", found_as: "Canary Wharf, London" } }];
    eq(csvRows(text(await exported(named)))[P01.name]?.[2], "city centre", "c175 round trip: a location that was sent keeps its precision");

    // ------------------------------------------------------------ test 7: a field sent by a script
    const script = (name, refused_point, more = {}) => ({ name, location: null, problem: "Sent reason", refused_point, ...more });
    const odd = csvRows(text(await exported([
      script("text", { latitude: "abc", longitude: "def", precision: "x" }, { city: "Rotterdam" }), script("nulls", { latitude: null, longitude: null, precision: null }),
      script("not an object", "56, 3"), script("named", { latitude: 56, longitude: 3, precision: "city centre" }), script("no precision", { latitude: 56, longitude: 3 }),
      script("empty", { latitude: 56, longitude: 3, precision: "" }), script("number", { latitude: 56, longitude: 3, precision: 7 }),
      script("long", { latitude: 56, longitude: 3, precision: "p".repeat(100) }), script("unusable", { latitude: 121, longitude: 14, precision: "city centre" }),
      script("no reason", { latitude: 56, longitude: 3, precision: "coordinates" }, { problem: null }),
    ])));
    const sentReason = ["", "", "", "", "Sent reason"];
    eq([odd.text, odd.nulls, odd["not an object"]], [sentReason, sentReason, sentReason], "c175 script: text or null as the numbers: no error, no point, the reason stays");
    eq(["named", "no precision", "empty", "number", "long", "unusable"].map((n) => [odd[n][2], odd[n][4]]), [
      ["city centre (refused)", "Sent reason"], ["coordinates (refused)", "Sent reason"], ["coordinates (refused)", "Sent reason"], ["coordinates (refused)", "Sent reason"],
      [`${"p".repeat(80)} (refused)`, "Sent reason"], ["coordinates (not usable)", "Sent reason"],
    ], "c175 script: a text precision is kept, cut to 80; otherwise the engine's own, and a null precision stays null");
    eq(odd["no reason"], ["56", "3", "coordinates (refused)", "", SEA], "c175 script: refused again with no reason sent, the engine's own");
    // as a card sends it when a later engine refuses a point that was located when the card was opened
    const older = [{ name: "Older card", location: { latitude: 56, longitude: 3, precision: "city centre" }, problem: null }];
    eq(csvRows(text(await exported(older)))["Older card"], ["56", "3", "city centre (refused)", "", SEA], "c175 script: sent as located and refused now, it keeps how it was found");

    const outOfRange = [{ name: "Ninety five", city: "Rotterdam", latitude: 95, longitude: 10 }];
    eq(csvRows(text(await exported(outOfRange)))["Ninety five"], ["95", "10", "coordinates (not usable)", "", BAD], "c175 script: latitude 95 with a city is not looked up by its city");
    const pdfFor = async (assets) => { const r = await post({ format: "hazard-pdf", hazard: "river_flood", assets }); return [r.status, (await r.json()).error?.message]; };
    eq(await pdfFor(outOfRange), [422, BAD], "c175 script: its hazard PDF answers 422 with the reason");
    eq((await pdfFor([script("only refused_point", { latitude: 56, longitude: 3, precision: "coordinates" })]))[0], 400, "c175 script: a hazard PDF for an asset with only refused_point answers 400");
    eq(asked, [], "c175 script: no address search is made");
  });
}

// ---------------------------------------------------------------- test 8: nothing else moved (the SHA-256 pairs are in the build notes)
ok(sampled.full.assets.every((a) => !("refused_point" in a) && a.location), "c175: no asset of the sample has the key");

// ---------------------------------------------------------------- test 9: the portfolio PDF does not print the point
{
  const { full } = await screen([P01, { name: "North Sea", latitude: 56, longitude: 3 }]);
  const doc = await PDFDocument.load(await buildPdf({ result: full, image: null, reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: LINKS.pdfFooter }));
  const drawn = doc.getPages().flatMap((p) => {
    const c = p.node.Contents();
    const streams = c instanceof PDFArray ? c.asArray().map((r) => doc.context.lookup(r)) : [c];
    return streams.flatMap((s) => [...Buffer.from(decodePDFRawStream(s).decode()).toString("latin1").matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)].map((m) => Buffer.from(m[1], "hex").toString("latin1")));
  });
  const line = drawn.filter((s) => s.startsWith("Not scored: "));
  eq([line.length, line[0]?.startsWith("Not scored: Check the coordinates"), drawn.some((s) => s.includes("Coordinates read"))], [1, true, false], "c175 PDF: the refused line is the reason without the point");
  const font = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica);
  const width = font.widthOfTextAtSize(`Not scored: ${BAD}`, 7.5);
  ok(width <= 567.89, `c175 PDF: the reason for unusable coordinates fits the line (${width.toFixed(1)} of 567.89 pt)`);
}
