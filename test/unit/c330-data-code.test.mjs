// c330: every result names the data tile files it read: full.data = { code, files }, and the code beside the build.
// Spec: Climate/specs/c330 (Test plan 1 to 12 and 14; 13 is in c077's own file). No hash or code of a real tile is written
// here: GitHub's check can run on other tiles than a developer's, so every expected value is worked out from the files.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { gzipSync, gunzipSync, inflateRawSync } from "node:zlib";
import { PDFDocument, PDFArray, StandardFonts, decodePDFRawStream } from "pdf-lib";
import { Reader, GRIDS } from "../../src/grids.js";
import { screenPortfolio, buildResult } from "../../src/screen.js";
import { handleApi } from "../../src/api.js";
import { NOMINATIM } from "../../src/geocode.js";
import { BUILD, buildLabel } from "../../src/changes.js";
import { APP, REPORT, LINKS } from "../../src/config.js";
import { HAZARD_IDS } from "../../src/hazards.js";
import { toCsv, toXlsx } from "../../src/exports.js";
import { reportText } from "../../src/text.js";
import { buildPdf, buildHazardPdf, ukDate } from "../../src/report.js";
import { buildZip } from "../../src/zipexport.js";
import { fakeEnv } from "../env.mjs";
import { ok, eq, sample } from "./check.mjs";

const { env, rows, res, A } = await sample();
const full = res.full;
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const fileOf = (name) => readFileSync(new URL(`../../public/grids/${name}`, import.meta.url));
const nameOf = (line) => line.slice(66);
const codeOf = (files) => sha(files.map((l) => `${l}\n`).join("")).slice(0, 8);
const screen = async (list, e = env) => buildResult(await screenPortfolio(list, e, {}), "2026-12-03");
const row = (ref) => rows.find((r) => r.ref === ref);
const scored = (f) => f.assets.map((a) => [a.overall, a.scores, a.risk]);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// A stand-in ASSETS that answers some paths itself: `answer(path)` returns a Response, or nothing for the real file.
const standIn = (answer, e = env) => ({ ...e, ASSETS: { fetch: async (req) => answer(new URL(req.url).pathname) ?? e.ASSETS.fetch(req) } });

// ---------------------------------------------------------------- 1. the rule, at P03 (spec, worked example 1)
const P03 = (await screen([row("P03")])).full;
{
  const names = ["clim/6-9.bin", "flood/c/32-49.bin", "flood/r/32-49.bin"];
  const files = names.map((n) => `${sha(fileOf(n))}  ${n}`);
  eq(P03.data?.files, files, "c330 1: P03 reads three files, each line its file's own hash, two spaces and its name");
  eq(P03.data?.code, codeOf(files), "c330 1: the code is the first 8 characters of the SHA-256 of those lines");
  eq([P03.build, Object.keys(P03).indexOf("data") - Object.keys(P03).indexOf("build")], [BUILD, 1], "c330 1: the field sits after build");
}

// ---------------------------------------------------------------- 2. the 12 sample assets
{
  const lines = full.data.files;
  ok(lines.length > 12 && lines.every((l) => /^[0-9a-f]{64}  (clim|flood\/[rc])\/\d+-\d+\.bin$/.test(l)), "c330 2: each line is a hash and a climate or 1 km flood file");
  eq(lines.filter((l) => l !== `${sha(fileOf(nameOf(l)))}  ${nameOf(l)}`), [], "c330 2: every line's hash is its file's");
  eq(lines.map(nameOf), [...new Set(lines.map(nameOf))].sort(), "c330 2: one line a file, in name order");
  eq(full.data.code, codeOf(lines), "c330 2: the code stands for the lines");
  eq((await screen([...rows].reverse())).full.data, full.data, "c330 2: the assets in reverse order give the same data");
}

// ---------------------------------------------------------------- 3. it follows the bytes
{
  const file = fileOf("clim/6-9.bin"), other = gzipSync(gunzipSync(file), { level: 1 });
  ok(!other.equals(file), "c330 3: the same values compressed differently");
  const got = (await screen([row("P03")], standIn((p) => (p === "/grids/clim/6-9.bin" ? new Response(other) : null)))).full;
  eq(scored(got), scored(P03), "c330 3: every score is equal");
  eq(got.data.files.filter((l) => !P03.data.files.includes(l)), [`${sha(other)}  clim/6-9.bin`], "c330 3: one line differs");
  ok(got.data.files.length === 3 && got.data.code !== P03.data.code, "c330 3: and so does the code");
}

// ---------------------------------------------------------------- 4. a missing file
{
  const gone = (await screen([row("P03")], standIn((p) => (p === "/grids/flood/c/32-49.bin" ? new Response("no", { status: 404 }) : null)))).full;
  eq(gone.data.files, P03.data.files.filter((l) => nameOf(l) !== "flood/c/32-49.bin"), "c330 4: a file that does not exist has no line");
  ok(gone.data.code !== P03.data.code, "c330 4: and the code differs");
  const none = (await screen([row("P03")], standIn(() => new Response("no", { status: 404 })))).full;
  ok(!("data" in none) && none.assets.length === 1, "c330 4: with no climate file and no flood file there is no data");
  ok(!("data" in (await screen([{ name: "Nowhere" }])).full), "c330 4: nor where no asset was located");
}

// ---------------------------------------------------------------- 5. read twice, and what is held
{
  const g = GRIDS.flood, values = new Uint8Array(g.tile * g.tile * g.layers.length * g.rps.length);
  const first = gzipSync(values);
  values[0] = 1;
  const second = gzipSync(values);
  const many = async (answer) => {
    const asked = [];
    const reader = new Reader(standIn((p) => { asked.push(p); return new Response(answer(p, asked.filter((x) => x === p).length)); }), undefined, { fingerprint: true });
    for (let tx = 0; tx < 20; tx++) await reader.floodTile("r", 1, tx);   // more than the 16 flood tiles kept
    await reader.floodTile("r", 1, 0);
    return { reader, asked, data: await reader.dataRead() };
  };
  const same = await many(() => first);
  eq([same.asked.length, same.data.files.length, new Set(same.data.files.map(nameOf)).size], [21, 20, 20], "c330 5: a file read twice has one line");
  const changed = await many((p, n) => (n > 1 ? second : first));
  eq(changed.data.files.filter((l) => nameOf(l) === "flood/r/1-0.bin"), [sha(first), sha(second)].sort().map((h) => `${h}  flood/r/1-0.bin`),
    "c330 5: other bytes on the second read keep both lines, so the code is that of neither set");
  eq(changed.data.code, codeOf(changed.data.files), "c330 5: and the code stands for both");
  const held = await Promise.all(changed.reader.reads);
  ok(held.length === 21 && held.every((v) => v === undefined), "c330 5: what is kept for the wait settles to nothing, never to a tile");
  const broken = new Reader(standIn(() => new Response("down", { status: 500 })), undefined, { fingerprint: true });
  await broken.floodTile("r", 1, 1).catch(() => null);
  eq([broken.reads.length, (await Promise.all(broken.reads))[0] === undefined, await broken.dataRead()], [1, true, null],
    "c330 5: a read that fails settles to nothing too, and gives no line");
}

// ---------------------------------------------------------------- 6. a failed fingerprint
{
  const subtle = globalThis.crypto.subtle, real = subtle.digest.bind(subtle), loose = [];
  const catcher = (e) => loose.push(String(e));
  const down = () => { throw new Error("digest is down"); };
  const rejected = () => Promise.reject(new Error("digest rejected"));
  const failing = async (which) => {
    let calls = 0;
    Object.defineProperty(subtle, "digest", { configurable: true, value: (...args) => which(++calls, args) });
    try {
      const got = (await screen([row("P03")])).full;
      await wait(20);                                                          // long enough for a loose rejection to be seen
      return got;
    } finally {
      delete subtle.digest;
    }
  };
  process.on("unhandledRejection", catcher);
  try {
    const cases = [
      ["every one throws", down],
      ["every one is rejected", rejected],
      ["one file's throws", (n, args) => (n === 1 ? down() : real(...args))],
      ["one file's is rejected", (n, args) => (n === 2 ? rejected() : real(...args))],
      ["the code's own throws", (n, args) => (n === 4 ? down() : real(...args))],        // P03 reads three files
      ["the code's own is rejected", (n, args) => (n === 4 ? rejected() : real(...args))],
    ];
    for (const [what, which] of cases) {
      const got = await failing(which);
      eq(scored(got), scored(P03), `c330 6, ${what}: the screening goes on and the scores are the normal run's`);
      ok(!("data" in got), `c330 6, ${what}: no data, and never a code for part of the files`);
    }
    eq(loose, [], "c330 6: no rejection is left unhandled");
  } finally {
    process.off("unhandledRejection", catcher);
  }
  eq((await screen([row("P03")])).full.data, P03.data, "c330 6: crypto.subtle is back");
}

// ---------------------------------------------------------------- 7. the 90 m maps
const JG = GRIDS["flood-jrc"];
const dry = gzipSync(new Uint8Array(JG.tile * JG.tile * JG.layers));
const object = (bytes) => ({ arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });
// A stand-in bucket of dry tiles. `get(key)` may answer itself; log keeps the keys asked for.
const bucket = (log, answer = () => null) => ({ async get(key) { log.push(key); return (await answer(key)) ?? object(dry); } });
{
  const log = [];
  const with90 = (await screen([row("P03")], { ...env, FLOOD_JRC: bucket(log) })).full;
  const jrc = with90.data.files.filter((l) => nameOf(l).startsWith("flood-jrc/"));
  ok(log.length > 0 && log.every((k) => k.startsWith("flood-jrc/v2.1.2/")), "c330 7: the 90 m keys hold the version folder");
  eq(jrc, [...new Set(log)].sort().map((k) => `${sha(dry)}  ${k}`), "c330 7: each 90 m file read has a line, under its key");
  eq(with90.data.files, [...with90.data.files].sort((a, b) => (nameOf(a) < nameOf(b) ? -1 : 1)), "c330 7: in byte order, flood-jrc/ before flood/");
  eq(with90.data.files.filter((l) => !nameOf(l).startsWith("flood-jrc/")), P03.data.files, "c330 7: every climate and 1 km flood line is the same without the binding");
  ok(with90.data.code !== P03.data.code && with90.data.code === codeOf(with90.data.files), "c330 7: and the code differs");
}

// ---------------------------------------------------------------- 8. a 90 m file that fails
{
  const CORNER = { name: "corner", latitude: 23.8005, longitude: 90.3997, type: "Office" };   // c053: four 90 m tiles meet here
  const log = [];
  const whole = await screenPortfolio([CORNER], { ...env, FLOOD_JRC: bucket(log) }, {});
  const keys = [...new Set(log)].sort(), failed = keys[0], others = keys.slice(1);
  eq([keys.length, whole.assets[0].ctx.riverMap], [4, "jrc90"], "c330 8: the corner asset reads four 90 m tiles, on the 90 m map");
  const failing = (delay) => bucket([], async (key) => {
    if (key === failed) throw new Error("R2 is down");
    if (delay) await wait(delay);
    return null;
  });
  const jrcNames = (data) => data.files.map(nameOf).filter((n) => n.startsWith("flood-jrc/"));
  const slow = await screenPortfolio([CORNER], { ...env, FLOOD_JRC: failing(600) }, {});
  eq([jrcNames(slow.data), slow.assets[0].ctx.riverMap, slow.assets[0].ctx.riverReason], [others, "aqueduct1km", "unavailable"],
    "c330 8: the three that arrive late have lines, the failed one has none, and the river map is the 1 km one");
  const quick = await screenPortfolio([CORNER], { ...env, FLOOD_JRC: failing(0) }, {});
  eq(quick.data, slow.data, "c330 8: with no delay the data is the same");
  // the list asked for the moment the window has failed, with the other three still on their way
  const reader = new Reader({ ...env, FLOOD_JRC: failing(100) }, undefined, { fingerprint: true });
  await reader.jrcCells(CORNER.latitude, CORNER.longitude, 11).catch(() => null);
  eq(jrcNames(await reader.dataRead()), others, "c330 8: the list waits for every read that was started");
  const text = Buffer.from("not a gzip file");
  const broken = await screenPortfolio([CORNER], { ...env, FLOOD_JRC: bucket([], (key) => (key === failed ? object(text) : null)) }, {});
  eq([broken.data.files.filter((l) => nameOf(l) === failed), jrcNames(broken.data), broken.assets[0].ctx.riverMap, broken.assets[0].ctx.riverReason],
    [[`${sha(text)}  ${failed}`], keys, "aqueduct1km", "unavailable"],
    "c330 8: a file that arrives and cannot be unpacked has a line with the hash of what arrived, and the river map is the 1 km one");
}

// ---------------------------------------------------------------- the readers of a ZIP and of a PDF
const unz = (buf) => {
  const b = Buffer.from(buf), files = {};
  let eo = b.length - 22; while (b.readUInt32LE(eo) !== 0x06054b50) eo--;
  let off = b.readUInt32LE(eo + 16);
  for (let k = 0; k < b.readUInt16LE(eo + 10); k++) {
    const m = b.readUInt16LE(off + 10), cs = b.readUInt32LE(off + 20), nl = b.readUInt16LE(off + 28), lo = b.readUInt32LE(off + 42);
    const name = b.toString("utf8", off + 46, off + 46 + nl);
    const ds = lo + 30 + b.readUInt16LE(lo + 26) + b.readUInt16LE(lo + 28);
    const data = b.subarray(ds, ds + cs);
    files[name] = m === 8 ? inflateRawSync(data) : data;
    off += 46 + nl + b.readUInt16LE(off + 30) + b.readUInt16LE(off + 32);
  }
  return files;
};
// Each page as the strings it draws; the first three of a page are its head: the firm's name, the title and the right-hand text.
const pagesOf = async (bytes) => {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((p) => {
    const c = p.node.Contents();
    const streams = c instanceof PDFArray ? c.asArray().map((r) => doc.context.lookup(r)) : [c];
    const body = streams.map((s) => Buffer.from(decodePDFRawStream(s).decode()).toString("latin1")).join("\n");
    return [...body.matchAll(/1 0 0 1 (-?[\d.]+) (-?[\d.]+) Tm\s*<([0-9A-Fa-f]+)>\s*Tj/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]), s: Buffer.from(m[3], "hex").toString("latin1") }));
  });
};

// ---------------------------------------------------------------- 9. a download carries the card's code
{
  const realFetch = globalThis.fetch, gap = NOMINATIM.gapMs;
  globalThis.fetch = async () => new Response("[]", { headers: { "content-type": "application/json" } });   // nothing found
  NOMINATIM.gapMs = 0;
  try {
    const e = fakeEnv();
    const post = async (path, body) => (await handleApi(path, new Request(`https://x${path}`, { method: "POST", body: JSON.stringify(body) }), e, "https://x")).json();
    const list = [row("P03"), { name: "at sea", latitude: 56, longitude: 3 }, { name: "nowhere", address: "c330 Nowhere Street" }];
    const { structured } = await post("/api/screen", { assets: list });
    eq(structured.assets.map((a) => [!!a.location, !!a.refused_point]), [[true, false], [false, true], [false, false]], "c330 9: one on land, one refused at sea, one not located");
    const code = structured.data?.code;
    ok(/^[0-9a-f]{8}$/.test(code), "c330 9: POST /api/screen gives the files and the code");
    eq(code, codeOf(structured.data.files), "c330 9: the code of structured.data.files");
    // the fields the card sends (app.html, exportAs)
    const sent = structured.assets.map((a) => ({ ref: a.ref, name: a.name, address: a.address, city: a.city, country: a.country, type: a.type, value: a.value, revenue: a.revenue,
      location: a.location, problem: a.problem, refused_point: a.refused_point, value_currency: a.value_currency, revenue_currency: a.revenue_currency }));
    const stored = async (format) => {
      const { url } = await post("/api/export", { format, assets: sent });
      const id = url.match(/\/export\/([^.]+)\./)[1];
      return Buffer.from((await e.EXPORTS.getWithMetadata(`x/${id}`)).value);
    };
    const csv = (await stored("csv")).toString("utf8");
    eq(csv.match(/, build \d+, data ([0-9a-f]{8})\. Scores 1 Very low/)?.[1], code, "c330 9: the CSV's closing line has the code of the card's screening");
    const inZip = Object.entries(unz(await stored("zip"))).filter(([n]) => n.endsWith(".pdf"));
    ok(inZip.length > 1, "c330 9: the ZIP holds the portfolio PDF and hazard PDFs");
    const without = [];
    for (const [name, bytes] of inZip) if (!(await pagesOf(bytes)).every((page) => page[2].s.includes(`, data ${code}  `))) without.push(name);
    eq(without, [], "c330 9: every page of every PDF in the ZIP prints that code");
  } finally {
    globalThis.fetch = realFetch;
    NOMINATIM.gapMs = gap;
  }
}

// ---------------------------------------------------------------- 10. off by default
{
  const plain = new Reader(env);
  await plain.point("clim", A.P03.location.latitude, A.P03.location.longitude);
  eq([plain.reads, plain.prints, await plain.dataRead()], [null, null, null], "c330 10: a Reader made without asking keeps nothing");
  const subtle = globalThis.crypto.subtle, real = subtle.digest.bind(subtle);
  let calls = 0;
  Object.defineProperty(subtle, "digest", { configurable: true, value: (...args) => { calls++; return real(...args); } });
  try {
    const post = (path, body) => handleApi(path, new Request(`https://x${path}`, { method: "POST", body: JSON.stringify(body) }), env, "https://x");
    const at = { lat: A.P03.location.latitude, lon: A.P03.location.longitude };
    eq([(await post("/api/flood-window", at)).status, (await post("/api/hazard-window", { ...at, hazard: "extreme_heat" })).status, calls], [200, 200, 0],
      "c330 10: the map routes take no fingerprint");
  } finally {
    delete subtle.digest;
  }
}

// ---------------------------------------------------------------- 11. what the tool's clients see
{
  const code = full.data.code;
  ok(!("data" in res.compact) && !JSON.stringify(res.compact).includes(code) && !res.text.includes(code) && !/\bdata [0-9a-f]{8}\b/.test(res.text),
    "c330 11: the compact result and the short text have no data code");
  eq(reportText(full).split("\n")[0].endsWith(`, build ${BUILD}, data ${code}.`), true, "c330 11: the text report's first line has it");
}

// ---------------------------------------------------------------- 12. every place prints it
eq([buildLabel({ version: "2.0.0", build: 7, data: { code: "0000000a" } }), buildLabel({ version: "2.0.0", build: 7 })],
  ["version 2.0.0, build 7, data 0000000a", "version 2.0.0, build 7"], "c330 12: the label reads the result");
const ID = "TESTTESTTESTTEST";
const INFO = { title: "Climate risk screening", subject: "s", creator: "c" };
const portfolio = async (r) => pagesOf(await buildPdf({ result: r, image: null, reportId: ID, info: INFO, footerUrl: "https://example" }));
const hazardPdf = async (r, asset, hazard = "river_flood") => pagesOf(await buildHazardPdf({ result: r, asset, hazard, maps: [null, null], reportId: ID, info: REPORT, footerUrl: "https://example" }));
// The card's About block, cut out of src/app.html and run.
const aboutSrc = (readFileSync(new URL("../../src/app.html", import.meta.url), "utf8").match(/^  function aboutHtml\([^]*?^  \}$/m) || [""])[0];
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const about = (r) => new Function("S", "esc", "whyNot", `${aboutSrc}\nreturn aboutHtml();`)({ result: r }, esc, () => "");
{
  const bare = { ...full };
  delete bare.data;
  for (const [what, r, tail] of [["the sample result", full, `, data ${full.data.code}`], ["the code set to 0000000a", { ...full, data: { ...full.data, code: "0000000a" } }, ", data 0000000a"], ["no data", bare, ""]]) {
    const label = `version ${APP.version}, build ${BUILD}${tail}`;
    const book = unz(await toXlsx(r, "https://example"));
    const zipped = unz((await buildZip({ result: { ...r, assets: r.assets.slice(0, 1) }, reader: new Reader(env), image: null, reportId: ID, info: REPORT, links: LINKS })).bytes);
    const text = reportText(r), csv = toCsv(r, "https://example");
    const row2 = book["xl/worksheets/sheet1.xml"].toString("utf8").match(/<row r="2"[^>]*>.*?<t[^>]*>(.*?)<\/t>/)[1];
    const readme = Object.entries(zipped).find(([n]) => n.endsWith("/README.txt"))[1].toString("utf8");
    const closing = `Air & Flood Consultants, ${r.checked_on}, ${label}. Scores 1 Very low`;
    ok(text.split("\n")[0].endsWith(`Checked ${r.checked_on}, ${label}.`), `c330 12, ${what}: the text report's first line`);
    ok(csv.includes(closing), `c330 12, ${what}: the CSV's closing line`);
    ok(readme.includes(closing), `c330 12, ${what}: the ZIP's README`);
    ok(row2.endsWith(` · ${label}`), `c330 12, ${what}: Excel, Summary row 2: ${row2}`);
    const head = `${ukDate(r.checked_on)}  ·  V${label.slice(1)}  ·  Ref ${ID.slice(0, 8)}`;
    const pdfs = [await portfolio(r), await hazardPdf(r, r.assets[0])];
    for (const pages of pdfs) eq(pages.map((page) => page[2].s), pages.map(() => head), `c330 12, ${what}: the head of every page of a PDF`);
    const card = about(r);
    ok(card.includes(` Screened ${r.checked_on} with ${label}.</p>`), `c330 12, ${what}: the card's About line`);
    const strings = [text, csv, readme, card, ...Object.entries(book).filter(([n]) => n.endsWith(".xml")).map(([, x]) => x.toString("utf8")), ...pdfs.flat(2).map((q) => q.s)];
    ok(strings.every((s) => !s.includes("undefined")) && (tail || strings.every((s) => !/, data [0-9a-f]{8}\b/.test(s))), `c330 12, ${what}: "undefined" is nowhere, and no code where there is none`);
  }
  ok(readFileSync(new URL("../../src/app.generated.js", import.meta.url), "utf8").includes("', data ' + esc(r.data.code)"), "c330 12: the card was rebuilt");
}

// ---------------------------------------------------------------- 14. the longer head of the PDF pages
{
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const drawn = (s, f, size) => [...s].reduce((t, ch) => t + f.widthOfTextAtSize(ch, size), 0);
  // every page's title, and the firm's name above it, end before the right-hand text starts
  const clear = (pages) => pages.every(([firm, title, right], i) => right.x - (title.x + drawn(title.s, bold, i ? 12 : 16)) >= 7.99 && right.x > firm.x + drawn(firm.s, bold, 7.5));
  const bare = { ...full };
  delete bare.data;
  const asset = full.assets.find((a) => a.ref === "P03");
  for (const hazard of HAZARD_IDS) {
    const pages = await hazardPdf(full, asset, hazard);
    ok(clear(pages), `c330 14: no title of the ${hazard} PDF reaches the right-hand text`);
    eq(pages.length, (await hazardPdf(bare, asset, hazard)).length, `c330 14: the ${hazard} PDF has the pages it had`);
  }
  const both = await portfolio(full);
  ok(clear(both), "c330 14: no title of the portfolio PDF reaches the right-hand text");
  eq(both.length, (await portfolio(bare)).length, "c330 14: the portfolio PDF has the pages it had");
}
