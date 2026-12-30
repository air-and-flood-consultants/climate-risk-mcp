// c039: a future view where river flooding reads lower than Today says that Today's river map and the future ones come from
// different model runs. No figure changes. Spec: Climate/specs/c039 (Formula and Test plan). The 90 m tiles are made up,
// in memory: nothing here needs the real ones.
import { gzipSync, inflateRawSync } from "node:zlib";
import { PDFDocument, PDFArray, StandardFonts, decodePDFRawStream } from "pdf-lib";
import { GRIDS, Reader } from "../../src/grids.js";
import { HORIZONS, REPORT, LINKS } from "../../src/config.js";
import { jrcRiverDepths } from "../../src/impacts.js";
import { BELOW_TODAY_NOTE, NO_CHANGE_NOTE } from "../../src/river.js";
import { screenPortfolio, buildResult, noteBelowToday, noteOrder, METHOD } from "../../src/screen.js";
import { buildPdf, buildHazardPdf, hazardPdfModel, portfolioFlags } from "../../src/report.js";
import { toCsv, toXlsx } from "../../src/exports.js";
import { buildZip } from "../../src/zipexport.js";
import { reportText } from "../../src/text.js";
import { ok, eq, sample, HAZARD_PDF_PAGES } from "./check.mjs";

const { env, rows, run, res, A } = await sample();
const full = res.full;
const NOTE = "River flooding: lower than Today in depth, score or damage, but the two come from different model runs, so the fall is not to be read as less risk from the climate";
const LIMIT = "Today's river map and the future river maps come from different model runs, so a change from Today to a future view mixes the change of run with the change in climate, and a fall is not to be read as less risk from the climate. Where a future view reads lower in depth, score or damage (to 3 decimals of a percent), the asset's detail in the card, the CSV and Excel files and the hazard PDFs say so.";
const MAPS_DISAGREE = "Global river flood maps often disagree on where floods reach, so another map may differ here: check the national or local flood map.";
const REPORT_LINE = "Today's river map and the future ones come from different model runs, so a fall from Today is not to be read as less risk from the climate.";
const FOOTNOTE = "* see Flags: borrowed data, the map used, or a figure lower than Today or than under a lower scenario.";
const FUTURES = HORIZONS.filter((h) => h.family);
const has = (s) => !!s?.notes?.includes(BELOW_TODAY_NOTE);
const said = (a) => HORIZONS.filter((h) => has(a.scores.river_flood[h.id])).map((h) => h.id);
const thousandths = (s) => Math.round(100 * (s.impact?.ead ?? 0) * 1000);   // damage as the note compares it: % to 3 decimals

eq(BELOW_TODAY_NOTE, NOTE, "c039: the note's words");

// ---------------------------------------------------------------- 1. the sample: Houston's 18 future views and nowhere else
{
  const found = full.assets.flatMap((a) => Object.entries(a.scores).flatMap(([hazard, by]) => HORIZONS.filter((h) => has(by[h.id])).map((h) => `${a.ref} ${hazard} ${h.id}`)));
  eq(found, FUTURES.map((h) => `P04 river_flood ${h.id}`), "c039: the note is on Houston's 18 future river views and on nothing else");
  eq(FUTURES.length, 18, "c039: 18 future views");
  // a second route: the rule worked again from the run before its figures are rounded for the result
  const wrong = [];
  for (const a of run.assets) {
    const by = a.scores.river_flood, t = by.today;
    for (const h of FUTURES) {
      const s = by[h.id], lower = s.value < t.value || s.score < t.score || thousandths(s) < thousandths(t);
      if (lower !== has(s)) wrong.push(`${a.ref} ${h.id}`);
    }
  }
  eq([run.assets.length, wrong], [12, []], "c039: the rule worked a second way gives the same views for the 12 assets");
  // worked examples 1 (with) and 2 (without)
  const figures = (ref, v) => { const s = A[ref].scores.river_flood[v]; return [s.value, s.score, Math.round(100 * s.impact.ead * 1000) / 1000]; };
  eq([figures("P04", "today"), figures("P04", "ssp585_2050")], [[0.4, 3, 0.047], [0.3, 3, 0.03]], "c039 example 1: Houston, Today and 2050 SSP5-8.5");
  eq(A.P04.scores.river_flood.ssp585_2050.notes, ["SSP: flood maps from the matching RCP", NOTE], "c039 example 1: the view carries the note, after its own flag");
  eq([figures("P05", "today"), figures("P05", "ssp585_2050")], [[0.2, 3, 0.071], [1.4, 4, 0.1]], "c039 example 2: Phoenix, Today and 2050 SSP5-8.5");
  eq([A.P05.scores.river_flood.ssp585_2050.notes, said(A.P05)], [["SSP: flood maps from the matching RCP"], []], "c039 example 2: its own flag and no note");
}

// ---------------------------------------------------------------- 2. made scores
{
  const T = { value: 0.5, score: 4, impact: { ead: 0.0004677 } }, V = "ssp585_2050";
  const made = (today, over = {}) => ({ scores: { river_flood: Object.fromEntries(HORIZONS.map((h) => [h.id, { ...today, ...(over[h.id] || {}) }])) } });
  const run1 = (today, view) => { const a = made(today, { [V]: view }); noteBelowToday(a); return said(a); };
  eq(run1(T, { value: 0.4 }), [V], "c039: a lower depth alone gives the note");
  eq(run1({ value: 0, score: 2, impact: { ead: 0 } }, { score: 1 }), [V], "c039: a lower score alone, dry both times (2 to 1)");
  eq(run1(T, { score: 3 }), [V], "c039: a lower score alone at the same printed depth (4 to 3)");
  eq(run1(T, { impact: { ead: 0.0003 } }), [V], "c039: lower damage alone");
  eq(run1(T, {}), [], "c039: all equal: no note");
  eq(run1(T, { value: 0.6, score: 5, impact: { ead: 0.0005 } }), [], "c039: all higher: no note");
  eq(run1(T, { impact: { ead: 0.0004674 } }), [], "c039: damage lower only past the printed 3 decimals (0.047 both): no note");
  eq(run1({ value: 0, score: 1 }, {}), [], "c039: no impact figures: damage reads 0 both times");

  const shared = ["an earlier note"], a = made(T, { [V]: { value: 0.4, notes: shared } });
  a.scores.coastal_flood = { [V]: { value: 1, score: 4, notes: shared } };
  const bare = (s) => JSON.stringify(s, (k, v) => (k === "notes" ? undefined : v));
  const before = bare(a.scores);
  noteBelowToday(a);
  eq(a.scores.river_flood[V].notes, ["an earlier note", NOTE], "c039: an earlier note stays, and stays first");
  ok(a.scores.coastal_flood[V].notes === shared && shared.length === 1, "c039: the coastal score's notes, which were the same array, are as they were");
  eq(bare(a.scores), before, "c039: no field other than notes changes");

  const flat = made({ ...T, notes: [NO_CHANGE_NOTE] });
  noteBelowToday(flat);
  eq(said(flat), [], "c039: where every future equals today (the no change note), the note is not added");

  // with a scenario order note on the same view, the order note is last
  const o = made({ value: 0.5, score: 3 }, { [V]: { score: 2, value: 0.4 } });
  o.overall = Object.fromEntries(HORIZONS.map((h) => [h.id, { score: 3 }]));
  noteBelowToday(o);
  noteOrder(o);
  const notes = o.scores.river_flood[V].notes;
  eq([notes.length, notes[0], notes[1].includes(": scored lower than under ")], [2, NOTE, true], "c039: the scenario order note comes after this one");
}

// ---------------------------------------------------------------- 3. the 90 m map
const JG = GRIDS["flood-jrc"], JP = JG.tile * JG.tile;
const tileOf = (row, col, depths) => {             // one 240 x 240 tile with the seven depth bytes of one cell; the rest dry
  const t = new Uint8Array(JP * JG.layers);
  depths.forEach((v, i) => { t[i * JP + row * JG.tile + col] = v; });
  return gzipSync(t);
};
const withJrc = (lat, lon, depths) => {
  const { r, c } = Reader.jrcCell(lat, lon), key = `${JG.prefix}${Math.floor(r / JG.tile)}-${Math.floor(c / JG.tile)}.bin`, tile = tileOf(r % JG.tile, c % JG.tile, depths);
  return { ...env, FLOOD_JRC: { async get(k) { return k === key ? { arrayBuffer: async () => tile.buffer.slice(tile.byteOffset, tile.byteOffset + tile.byteLength) } : null; } } };
};
const WET = [4, 5, 7, 8, 9, 10, 12];              // decimetres at 10, 20, 50, 75, 100, 200 and 500 years
const screenAt = async (ref) => {
  const row = rows.find((x) => x.ref === ref), at = A[ref].location;
  return (await screenPortfolio([row], withJrc(at.latitude, at.longitude, WET), {})).assets[0];
};
{
  const h = await screenAt("P04"), by = h.scores.river_flood, t = by.today;
  eq([h.ctx.riverMap, t.value, t.score], ["jrc90", 0.9, 4], "c039 90 m: Houston reads the made 90 m cell today");
  ok(by.ssp585_2050.value < t.value && has(by.ssp585_2050), `c039 90 m: Aqueduct falls, so the 90 m depth for 2050 SSP5-8.5 does too (${by.ssp585_2050.value} m), with the note`);
  eq(said(h), FUTURES.filter((x) => by[x.id].value < t.value || by[x.id].score < t.score || thousandths(by[x.id]) < thousandths(t)).map((x) => x.id), "c039 90 m: the note is on the lower views and no others");
  const flat = await screenAt("P02"), fby = flat.scores.river_flood;
  eq([flat.ctx.riverMap, flat.ctx.riverFlat, FUTURES.every((x) => fby[x.id].notes?.includes(NO_CHANGE_NOTE)), said(flat)], ["jrc90", true, true, []], "c039 90 m: with no Aqueduct change to carry, the no change note and never this one");

  // worked example 3 (made-up depths): the view's 1 km depth of 0.5 m is met at 25 years on the 1980 curve
  const J = [0.3, 0.4, 0.7, 0.8, 0.9, 1.0, 1.1], r = jrcRiverDepths(J, [0, 0, 0.2, 0.5, 0.8, 1.2], [0, 0, 0.1, 0.3, 0.5, 0.9]);
  eq([r.rho[4].toFixed(6), r.depths[4].toFixed(3)], ["25.000000", "0.473"], "c039 example 3: the 90 m depth for the view is 0.473 m");
  const x = { scores: { river_flood: Object.fromEntries(HORIZONS.map((v) => [v.id, v.family ? { value: 0.5, score: 3 } : { value: 0.9, score: 4 }])) } };
  noteBelowToday(x);
  eq(said(x), FUTURES.map((v) => v.id), "c039 example 3: 0.9 m and score 4 today, 0.5 m and score 3 later: the note");
}

// ---------------------------------------------------------------- 4. the outputs
const unzip = (bytes) => {                         // by the central directory, inflating the deflated entries
  const z = Buffer.from(bytes), end = z.length - 22, files = {};
  for (let i = 0, p = z.readUInt32LE(end + 16); i < z.readUInt16LE(end + 10); i++) {
    const method = z.readUInt16LE(p + 10), size = z.readUInt32LE(p + 20), local = z.readUInt32LE(p + 42), name = z.subarray(p + 46, p + 46 + z.readUInt16LE(p + 28)).toString("utf8");
    const start = local + 30 + z.readUInt16LE(local + 26) + z.readUInt16LE(local + 28), raw = z.subarray(start, start + size);
    files[name] = (method === 8 ? inflateRawSync(raw) : raw).toString("utf8");
    p += 46 + z.readUInt16LE(p + 28) + z.readUInt16LE(p + 30) + z.readUInt16LE(p + 32);
  }
  return files;
};
const parseCsv = (text) => {                       // BOM and CRLF as toCsv writes them; "" inside quotes
  const out = [], s = text.replace(/^﻿/, "");
  let row = [], cell = "", q = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n") { row.push(cell); out.push(row); row = []; cell = ""; }
    else if (ch !== "\r") cell += ch;
  }
  return out;
};
// What a PDF draws, page by page, as one string each.
const drawn = async (bytes) => (await PDFDocument.load(bytes)).getPages().map((p) => {
  const doc = p.doc, c = p.node.Contents();
  const streams = c instanceof PDFArray ? c.asArray().map((r) => doc.context.lookup(r)) : [c];
  const body = streams.map((s) => Buffer.from(decodePDFRawStream(s).decode()).toString("latin1")).join("\n");
  return [...body.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)].map((m) => Buffer.from(m[1], "hex").toString("latin1")).join(" ");
});
const times = (hay, needle) => hay.split(needle).length - 1;
// The same result with this note taken out, and the notes key with it where nothing is left: what the outputs that do not
// print the note should be unable to tell apart.
const without = (assets) => assets.map((a) => ({ ...a, scores: Object.fromEntries(Object.entries(a.scores).map(([z, by]) => [z, Object.fromEntries(Object.entries(by).map(([v, s]) => {
  if (!has(s)) return [v, s];
  const { notes, ...rest } = s, left = notes.filter((n) => n !== BELOW_TODAY_NOTE);
  return [v, left.length ? { ...s, notes: left } : rest];
}))])) }));
const bare = { ...full, assets: without(full.assets) };
{
  const label = HORIZONS.find((h) => h.id === "ssp585_2050").label;
  const csv = parseCsv(toCsv(full, LINKS.exportFooter));
  const cell = csv.find((r) => r[0] === "P04" && r.includes(label));
  ok(cell.at(-1).split("; ").includes(NOTE), "c039: the CSV Notes cell of Houston 2050 SSP5-8.5 has the note");
  const book = unzip(await toXlsx(full, LINKS.exportFooter));
  eq(["xl/worksheets/sheet2.xml", "xl/worksheets/sheet3.xml"].map((n) => times(book[n], NOTE)), [18, 18], "c039: the Excel Scores and Impacts sheets have the note in Houston's 18 future rows");

  const one = { ...full, assets: [A.P04] };
  const zipped = unzip((await buildZip({ result: one, reader: new Reader(env), image: null, reportId: "TESTTESTTESTTEST", info: REPORT, links: LINKS })).bytes);
  const index = parseCsv(Object.entries(zipped).find(([n]) => n.endsWith("/maps/index.csv"))[1]);
  const col = (name) => index[0].indexOf(name);
  eq(index.slice(1).filter((r) => r[col("notes")].includes(NOTE)).map((r) => `${r[col("hazard")]} ${r[col("view")]}`), ["river_flood ssp585_2050"], "c039: maps/index.csv has the note for the one future river map and not for Today's");

  const m = hazardPdfModel(full, A.P04, "river_flood");
  const flag = m.flags.filter((f) => f.includes(NOTE));
  eq([flag.length, flag[0], m.grid.flatMap((r) => r.cells).filter((c) => c.star).length], [1, `* ${NOTE}: ${FUTURES.map((h) => h.short).join("; ")}`, 18], "c039: the river flood PDF has one flag line that lists the 18 views, and stars each");
  const stats = {};
  const pages = await drawn(await buildHazardPdf({ result: full, asset: A.P04, hazard: "river_flood", maps: [null, null], reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: "https://example", stats }));
  const all = pages.join(" ");
  eq([times(pages[0], FOOTNOTE), times(all, LIMIT), times(all, MAPS_DISAGREE)], [1, 1, 1], "c039: the river flood PDF draws the new footnote and the limit");
  ok(all.includes("River flooding: lower than Today in depth, score or damage"), "c039: the river flood PDF draws the note");
  eq([HAZARD_PDF_PAGES.includes(stats.pages), stats.dropped], [true, [0, 0]], "c039: the river flood PDF keeps its page limit and drops no line");
  const font = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica);
  ok(4 + font.widthOfTextAtSize(FOOTNOTE, 6.5) <= 384.9, "c039: the footnote fits under the grid, which is 384.9 points wide");

  const portfolio = async (r) => (await drawn(await buildPdf({ result: r, image: null, reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: LINKS.pdfFooter }))).join("\n");
  const pdf = await portfolio(full);
  eq([times(pdf, "River flooding: lower than Today"), portfolioFlags(full, full.horizons).list.some((f) => f.note === BELOW_TODAY_NOTE)], [0, false], "c039: the portfolio PDF does not print the note");
  ok(pdf === await portfolio(bare), "c039: the note puts no star and no other mark in the portfolio PDF");
  const text = reportText(full);
  eq([text.includes("River flooding: lower than Today"), text === reportText(bare), times(text, REPORT_LINE)], [false, true, 1], "c039: the text report has no note and no star for it, and says the runs differ in its limits");
  ok(text.includes(`levees and weirs. ${REPORT_LINE} Coastal maps leave out waves`), "c039: the text report's sentence on the runs has a space on each side");
  ok(!res.text.includes("River flooding: lower than Today") && !JSON.stringify(res.compact).includes("River flooding: lower than Today"), "c039: the short summary and structuredContent carry no note");
}

// ---------------------------------------------------------------- 5. the words
{
  const limit = METHOD.limits.filter((t) => t.startsWith("Small rivers and streams are not in the river flood maps."));
  eq(limit.length, 1, "c039: one limit on small rivers");
  ok(limit[0].endsWith(`no river flood data. ${LIMIT} ${MAPS_DISAGREE}`), "c039: the limit on small rivers ends with the two runs, then the maps that disagree");
  for (const t of [NOTE, LIMIT, MAPS_DISAGREE, REPORT_LINE, FOOTNOTE]) ok(!t.includes(String.fromCharCode(0x2014)) && !/error|wrong|corrected|bias|observed weather/i.test(t), `c039: plain words: ${t.slice(0, 40)}`);
}
