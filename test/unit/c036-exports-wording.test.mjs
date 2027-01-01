// c036: the exports say what the figures are, carry the flags into the portfolio PDF and label units right. Spec:
// Climate/specs/c036 (Test plan 1 to 6; 7, the page count, is in test/unit.mjs and c005-zip-export.test.mjs). Its own file (c096).
// No stored pin of a whole output (c115): every expected value is worked out here from the result, and the two texts are written out.
import { inflateRawSync } from "node:zlib";
import { PDFDocument, PDFArray, StandardFonts, decodePDFRawStream } from "pdf-lib";
import { BASIS_NOTE, SCORE_NOTE, csvClosing, toCsv, toXlsx } from "../../src/exports.js";
import { buildPdf, hazardPdfModel } from "../../src/report.js";
import { buildZip } from "../../src/zipexport.js";
import { METHOD, screenPortfolio, buildResult } from "../../src/screen.js";
import { Reader } from "../../src/grids.js";
import { HORIZONS, HORIZON, LINKS, REPORT } from "../../src/config.js";
import { BELOW_TODAY_NOTE } from "../../src/river.js";
import { buildLabel } from "../../src/changes.js";
import * as check from "./check.mjs";

// The test runner shows only the end of the output, so this file's failures are printed again at exit.
const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); check.ok(c, m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)?.slice(0, 600)}, want ${JSON.stringify(b)?.slice(0, 600)}`);
process.on("exit", () => { if (fails.length) console.log(`c036 FAILURES (${fails.length}):\n${fails.slice(0, 8).join("\n")}`); });

const { env, rows, res } = await check.sample();
const full = res.full;
const URL_ = "https://example";
const INFO = { title: "Climate risk screening", subject: "s", creator: "c" };

const BASIS = "Damage and disruption are expected annual figures from generic published curves (wildfire: an assumed loss rate), before insurance and any site measures; flood losses allow for any regional protection standard. Money is in the currency of the values given. Indicative screening, not a site-specific assessment or loss estimate.";
const SCORE = "A score rates the hazard at the point. Damage is worked out separately: for floods, from curves for the asset's type and continent, after the protection standard; for cyclones, from modelled winds and a regional curve, where the score counts past storms. Only flooding, cyclones and wildfire have a damage figure, so a High score for heat or drought adds no damage. A High score can therefore sit beside a small damage figure, and the reverse.";
eq([BASIS_NOTE, SCORE_NOTE], [BASIS, SCORE], "c036: the two texts are the spec's, word for word");

// ---------------------------------------------------------------- helpers: the workbook and the PDF read back
const unz = (buf) => {
  const b = Buffer.from(buf), files = {};
  let eo = b.length - 22; while (b.readUInt32LE(eo) !== 0x06054b50) eo--;
  let off = b.readUInt32LE(eo + 16);
  for (let k = 0; k < b.readUInt16LE(eo + 10); k++) {
    const m = b.readUInt16LE(off + 10), cs = b.readUInt32LE(off + 20), nl = b.readUInt16LE(off + 28), lo = b.readUInt32LE(off + 42);
    const name = b.toString("utf8", off + 46, off + 46 + nl);
    const ds = lo + 30 + b.readUInt16LE(lo + 26) + b.readUInt16LE(lo + 28);
    const data = b.subarray(ds, ds + cs);
    files[name] = (m === 8 ? inflateRawSync(data) : data).toString("utf8");
    off += 46 + nl + b.readUInt16LE(off + 30) + b.readUInt16LE(off + 32);
  }
  return files;
};
const plainText = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
// One sheet's rows: the number, the height where one is set, and each cell's value by column letter (null for an empty one).
const sheetRows = (xml) => [...xml.matchAll(/<row r="(\d+)"([^>]*)>([\s\S]*?)<\/row>/g)].map((m) => ({
  n: Number(m[1]),
  ht: m[2].match(/ ht="([^"]+)" customHeight="1"/)?.[1] ?? null,
  cells: Object.fromEntries([...m[3].matchAll(/<c r="([A-Z]+)\d+"[^>]*?(?:\/>|>([\s\S]*?)<\/c>)/g)].map((c) => {
    const v = (c[2] || "").match(/<v>([^<]*)<\/v>/), t = (c[2] || "").match(/<t[^>]*>([\s\S]*?)<\/t>/);
    return [c[1], v ? Number(v[1]) : t ? plainText(t[1]) : null];
  })),
}));
const book = async (result) => {
  const files = unz(await toXlsx(result, URL_));
  return { files, summary: sheetRows(files["xl/worksheets/sheet1.xml"]), impacts: sheetRows(files["xl/worksheets/sheet3.xml"]), method: sheetRows(files["xl/worksheets/sheet5.xml"]) };
};
// Each page of a PDF as the strings it draws, each with where it starts.
const pdfOf = async (result, image = null) => {
  const doc = await PDFDocument.load(await buildPdf({ result, image, reportId: "TESTTESTTESTTEST", info: INFO, footerUrl: URL_ }));
  return doc.getPages().map((p) => {
    const c = p.node.Contents();
    const streams = c instanceof PDFArray ? c.asArray().map((r) => doc.context.lookup(r)) : [c];
    const body = streams.map((s) => Buffer.from(decodePDFRawStream(s).decode()).toString("latin1")).join("\n");
    return [...body.matchAll(/1 0 0 1 (-?[\d.]+) (-?[\d.]+) Tm\s*<([0-9A-Fa-f]+)>\s*Tj/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]), s: Buffer.from(m[3], "hex").toString("latin1") }));
  });
};
// Text the PDF wraps over lines reads again when the strings are joined with spaces.
const joined = (pages) => pages.flat().map((q) => q.s).join(" ");
const times = (hay, needle) => hay.split(needle).length - 1;

// A JPEG that is only a header (8 bit, 1200 x 600, one channel): page 1 is laid out as it is with the card's map.
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x02, 0x58, 0x04, 0xb0, 0x01, 0x01, 0x11, 0x00, 0xff, 0xd9]);
const xlsx = await book(full);
const pdf = await pdfOf(full);

// ---------------------------------------------------------------- 1. the sentences
{
  const csv = toCsv(full, URL_);
  eq([times(csv, BASIS), times(csv, SCORE), csvClosing(full).endsWith(`${BASIS} ${SCORE}`)], [1, 1, true], "c036: the CSV closes with the two texts, each once, the second after the first");
  const one = { ...full, assets: full.assets.slice(0, 1) };
  const readme = unz((await buildZip({ result: one, reader: new Reader(env), image: null, reportId: "TESTTESTTESTTEST", info: REPORT, links: LINKS })).bytes);
  const txt = Object.entries(readme).find(([n]) => n.endsWith("/README.txt"))[1];
  eq([times(txt, BASIS), times(txt, SCORE)], [1, 1], "c036: the ZIP's README has the two texts, each once");
  const cellText = (sheet) => sheet.flatMap((r) => Object.values(r.cells)).filter((v) => typeof v === "string").join("\n");
  for (const [name, sheet] of [["Summary", xlsx.summary], ["Method", xlsx.method]]) eq([times(cellText(sheet), BASIS), times(cellText(sheet), SCORE)], [1, 1], `c036: Excel ${name} has the two texts, each once`);
  const all = joined(pdf), p1 = joined([pdf[0]]);
  eq([times(all, BASIS), times(all, SCORE), times(p1, BASIS), times(p1, SCORE)], [1, 1, 1, 0], "c036: the portfolio PDF has the two texts, each once, the basis sentence on page 1");
  const sheets = Object.entries(xlsx.files).filter(([n]) => n.startsWith("xl/worksheets/")).map(([, x]) => x).join("\n");
  eq([times(sheets, "the card flags these"), times(all, "the card flags these")], [0, 0], "c036: neither the workbook nor the portfolio PDF says the card flags the stand-ins");
  eq([times(sheets, "the Notes columns flag these"), times(all, "page 1 stars them; see Flags")], [2, 1], "c036: the workbook points to its Notes columns, the PDF to the stars on page 1 and its Flags");
}

// ---------------------------------------------------------------- 2. the Impacts sheet
const IMPACT_HEAD = ["Asset", "View", "Hazard", "Score", "What it means", "Expected annual damage %", "Damage % without defences", "Downtime days a year (floods: to full restoration)", "Days affected a year",
  "Working days lost to heat", "1-in-100 flood depth (m)", "Damage % in a 1-in-100 event after flood protection", "Protection (1 in N years)", "1-in-100 wind, 1-minute (m/s)", "Longest dry spell (days)",
  "Damage % in a 1-in-200 event at this asset, after flood protection, to two significant figures", "Notes"];     // c085: last before Notes
const LETTERS = "ABCDEFGHIJKLMNOPQ".split("");
{
  const rd = (v, n) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10 ** n) / 10 ** n);
  eq(LETTERS.map((c) => xlsx.impacts[0].cells[c]), IMPACT_HEAD, "c036: Impacts headers, A to M where they were and the two new columns before Notes, then c085's");
  const want = [];
  for (const a of full.assets) {
    if (!a.scores) continue;
    for (const h of HORIZONS) for (const z of full.hazards) {
      const s = a.scores[z.id][h.id];
      if (!s) continue;
      const m = s.impact || {}, flood = z.id === "river_flood" || z.id === "coastal_flood", dry = z.id === "drought";
      const affected = m.days_affected != null ? rd(m.days_affected, 2) : null;
      // c085: two significant figures, never below the 1-in-100 beside it
      const tail = a.risk?.per[h.id]?.by[z.id], p100 = rd(tail?.dr100_pct, 4);
      const p200 = tail?.dr200_pct == null ? null : Math.max(rd(Number(tail.dr200_pct.toPrecision(2)), 3), p100);
      want.push([a.name, h.label, z.label, s.score, s.text + (s.note ? `. ${s.note}` : ""), m.ead != null ? rd(m.ead * 100, 4) : null,
        m.ead_unprotected != null && m.ead_unprotected !== m.ead ? rd(m.ead_unprotected * 100, 4) : null, m.downtime_days != null ? rd(m.downtime_days, 2) : null,
        dry ? null : affected, m.lost_days != null ? rd(m.lost_days, 2) : null, flood ? m.d100 ?? null : null, rd(a.risk?.per[h.id]?.by[z.id]?.dr100_pct, 4),
        (z.id === "river_flood" ? a.region?.river_protection : z.id === "coastal_flood" ? a.region?.coastal_protection : null) || null,
        z.id === "tropical_cyclone" && m.w100 ? Math.round(m.w100 / 0.88) : null, dry ? affected : null, p200, (s.notes || []).join("; ") || null]);
    }
  }
  const got = xlsx.impacts.slice(1).map((r) => LETTERS.map((c) => r.cells[c] ?? null));
  const wrong = want.flatMap((w, i) => (JSON.stringify(w) === JSON.stringify(got[i]) ? [] : [`row ${i + 2}: ${JSON.stringify(got[i])} vs ${JSON.stringify(w)}`]));
  eq([got.length, wrong.length, wrong.slice(0, 2)], [want.length, 0, []], "c036: every Impacts cell, every asset and view, is the value worked out from the result");
  const column = (hazard, c) => want.filter((w) => w[2] === hazard).map((w) => w[LETTERS.indexOf(c)]).filter((v) => v != null).length;
  ok(column("Tropical cyclones", "N") > 100 && column("Drying and drought", "O") > 100 && column("Drying and drought", "I") === 0, "c036: the samples have winds in N and dry spells in O, and no drought days in I");

  // the hazard PDF prints the same 1-minute wind, in the seven views its table holds
  const differ = [];
  let compared = 0, winds = 0;
  for (const a of full.assets) {
    const figures = hazardPdfModel(full, a, "tropical_cyclone").figures, at = figures.columns.indexOf("1-in-100 wind, 1-minute (m/s)");
    for (const row of figures.rows) {
      const excel = xlsx.impacts.find((r) => r.cells.A === a.name && r.cells.B === HORIZON[row.view].label && r.cells.C === "Tropical cyclones");
      compared++;
      if (row.cells[at] !== "-") winds++;
      if (String(excel?.cells.N ?? "-") !== row.cells[at]) differ.push(`${a.ref} ${row.view}: ${excel?.cells.N} vs ${row.cells[at]}`);
    }
  }
  eq([compared, winds > 0, differ], [12 * 7, true, []], "c036: Excel's wind is the hazard PDF's cell in each of its seven views");
}

// ---------------------------------------------------------------- 3. the amount at High or above
const AMOUNT = "Value of the assets rated High or above (value exposed, not a loss)";
const screened = async (list) => buildResult(await screenPortfolio(list, env, {}), "2026-12-03").full;
// P01 and P05 without a value, and an asset that cannot be located but has one, which is in no total
const partFilled = await screened([...rows.map((r) => (["P01", "P05"].includes(r.ref) ? { ...r, value: "" } : r)), { ref: "X1", name: "Nowhere", value: "900000000" }]);
const noValues = await screened(rows.map((r) => ({ ...r, value: "" })));
{
  const run = async (label, result, subtitle) => {
    const { summary } = await book(result);
    const head = summary.find((r) => r.cells.A === "View").cells;
    eq([head.H, head.I, head.J, head.N], ["Share of value High or above", AMOUNT, "Expected annual damage (value)", "Annual loss incl. disruption"], `c036 ${label}: the amount is beside the share, and the five columns after it are J to N`);
    const located = result.assets.filter((a) => a.location), total = located.reduce((t, a) => t + (a.value || 0), 0);
    const got = [], want = [];
    for (const h of HORIZONS) {
      let amount = 0;
      for (const a of located) if (a.overall[h.id].score >= 4 && a.value) amount += a.value;
      const row = summary.find((r) => r.cells.A === h.label).cells;
      got.push([row.H, row.I]);
      want.push(total ? [`${Math.round((100 * amount) / total)}%`, Math.round(amount)] : ["n/a (no values)", "n/a (no values)"]);
    }
    eq([got.length, got], [19, want], `c036 ${label}: share and amount in all 19 views`);
    eq(summary[1].cells.A, `Air & Flood Consultants · 2026-12-03 · ${subtitle} · ${buildLabel(result)}`, `c036 ${label}: the line under the title`);
  };
  await run("all valued", full, "12 assets, 12 located · total value 480,000,000");
  await run("part filled", partFilled, "13 assets, 12 located · total value 377,000,000 (10 of 12 located assets have a value)");
  await run("no values", noValues, "12 assets, 12 located");
}

// ---------------------------------------------------------------- 4. the layout, on the produced file
{
  const scenarios = METHOD.scenarios.replace("the card flags these", "the Notes columns flag these");
  const DC = "Data centres take no recapture (0%). This is AFC's judgement, decided on 5 December 2026, not a Hazus figure: Hazus gives its IND5 class 98%, but a data centre's lost hours of service are not made up later.";
  for (const [name, file, sheet, last, width, texts] of [
    ["Summary", "xl/worksheets/sheet1.xml", xlsx.summary, "H", 108, [BASIS, METHOD.scale, SCORE, scenarios, METHOD.impacts, METHOD.var, ...METHOD.limits]],
    ["Method", "xl/worksheets/sheet5.xml", xlsx.method, "F", 140, [METHOD.scale, SCORE, scenarios, BASIS, METHOD.impacts, METHOD.var, DC, full.attribution, ...METHOD.limits]],
  ]) {
    const xml = xlsx.files[file];
    const widths = [...xml.matchAll(/<col min="\d+" max="\d+" width="([\d.]+)"/g)].map((m) => Number(m[1]));
    eq(widths.slice(0, last.charCodeAt(0) - 64).reduce((t, w) => t + w, 0), width, `c036 ${name}: the merged columns are ${width} wide`);
    const merges = [...xml.matchAll(/<mergeCell ref="([A-Z]+)(\d+):([A-Z]+)(\d+)"\/>/g)].map((m) => m.slice(1));
    const found = texts.map((t) => sheet.find((r) => r.cells.A === t));
    ok(found.every(Boolean), `c036 ${name}: every paragraph is in column A (${found.filter((r) => !r).length} missing)`);
    const lines = (t) => String(t).split("\n").reduce((n, l) => n + Math.ceil(l.length / width), 0);
    ok(texts.every((t) => 13 * lines(t) + 3 <= 409), `c036 ${name}: no paragraph needs more than the 409 points of a row`);
    eq(found.map((r) => r?.ht), texts.map((t) => String(13 * lines(t) + 3)), `c036 ${name}: each height is the spec's`);
    eq(merges.map(([a, i, b, j]) => `${a}${i}:${b}${j}`).sort(), found.map((r) => `A${r?.n}:${last}${r?.n}`).sort(), `c036 ${name}: one merged range for each paragraph over A to ${last}, and no other`);
    eq(new Set(merges.map((m) => m[1])).size, merges.length, `c036 ${name}: no two ranges share a row`);
    ok(found.every((r) => r && Object.entries(r.cells).every(([c, v]) => c === "A" || v == null)), `c036 ${name}: no other cell in a merged range has a value`);
    eq(sheet.filter((r) => r.ht != null).length, texts.length, `c036 ${name}: only the paragraphs have a set height`);
  }
}

// ---------------------------------------------------------------- 5. stars and flags
const KEYS = ["today", "ssp126_2050", "ssp245_2050", "ssp585_2050", "ssp585_2100", "rcp45_2050", "rcp85_2050"];
// c018's eleven texts and the 90 m map note. A later kind of note fails here, and has to decide whether it is a borrowing.
const BORROWED = [
  "Flood maps: no low-emissions run, RCP4.5 shown", "SSP: flood maps from the matching RCP", "Flood maps: 2080 shown for 2100",
  "RCP: local sea level from the matching SSP", "RCP: fire weather from the matching SSP (no open CMIP5 fire weather)",
  "RCP: SPEI-12 in the warmer-and-drier rule from the matching SSP", "Wildfire: no fire weather data here, so damage uses today's burn chance",
  "RCP: cyclone damage scales STORM's one future run (SSP5-8.5, 2015-2050) by the matching SSP's warming, up to that run's own change",
  "RCP: days above 30 C, heat index days, tropical nights from the matching SSP (no open CMIP5 data)",
  "RCP: SPEI-12 from the matching SSP (no open CMIP5 SPEI); dry spells are CMIP5",
  "SSP: cyclone damage scales STORM's one future run (SSP5-8.5, 2015-2050) by warming, up to that run's own change",
  "River flood: no 1 km change available here; today's 90 m depths are shown for every future",
];
const CLOSING = "Each count is the assets with that flag in at least one of the views named, and \"here\" means at those assets. The Notes columns of the Excel and CSV downloads say which assets, for every view.";
const NONE = "No view on page 1 uses data borrowed from another scenario or year. Flags for the other views are in the Notes columns of the Excel and CSV downloads.";
const STAR_NOTE = " * uses data borrowed from another scenario or year; see Flags.";
const COUNTS_NOTE = "Each cell counts assets; High+ is High and Very high.";
// The view labels of page 1's two tables, and which of them are starred.
const labels = (pages) => pages[0].map((q) => q.s).filter((s) => /^(Today|(2030|2050|2100), (SSP|RCP)\d[\d.-]*)( \*)?$/.test(s));
const starred = (pages) => [...new Set(labels(pages).filter((s) => s.endsWith(" *")).map((s) => s.slice(0, -2)))];
// The lines of the Flags list, each whole again, and what follows the list.
const flagList = (pages) => {
  const all = pages.flat().map((q) => q.s), i = all.indexOf("Flags");
  const j = all.findIndex((s, k) => k > i && (s.startsWith("Each count is") || s.startsWith("No view on page 1")));
  return { lines: i < 0 || j < 0 ? null : all.slice(i + 1, j).join(" ").split(/ (?=\* )/).filter(Boolean), after: all.slice(j).join(" ") };
};
{
  const borrowed = (n) => !n.startsWith("River flood: the 1 km Aqueduct map is used here") && n !== BELOW_TODAY_NOTE && !n.includes(": scored lower than under ");
  const expected = (result) => {
    const located = result.assets.filter((a) => a.location), found = new Map();
    for (const v of KEYS) for (const a of located) for (const z of result.hazards) for (const n of a.scores[z.id]?.[v]?.notes ?? []) {
      if (!borrowed(n)) continue;
      if (!found.has(n)) found.set(n, { views: new Set(), refs: new Set() });
      found.get(n).views.add(v);
      found.get(n).refs.add(a.ref);
    }
    return {
      starred: KEYS.filter((v) => [...found.values()].some((f) => f.views.has(v))).map((v) => HORIZON[v].label),
      notes: [...found.keys()],
      lines: [...found].map(([n, f]) => `* ${n} (${f.refs.size} of ${located.length} asset${located.length === 1 ? "" : "s"}): ${[...f.views].map((v) => HORIZON[v].short).join("; ")}`),
    };
  };
  const want = expected(full);
  eq([labels(pdf).length, starred(pdf)], [14, want.starred], "c036: page 1's two tables star the views the notes say");
  eq(starred(pdf), KEYS.slice(1).map((v) => HORIZON[v].label), "c036: for the sample all six future rows are starred and Today is not");
  eq([flagList(pdf).lines, flagList(pdf).after.startsWith(CLOSING)], [want.lines, true], "c036: the Flags list and its counts are the notes', then the closing sentence");
  const engine = new Set(full.assets.flatMap((a) => Object.values(a.scores).flatMap((z) => Object.values(z).flatMap((s) => s?.notes ?? []))));
  eq(want.notes.filter((n) => !engine.has(n) || !BORROWED.includes(n)), [], "c036: every listed flag is an engine note, unchanged, and one of the twelve borrowings");
  eq(want.lines.filter((l) => l.includes("(9 of 12 assets)")).map((l) => l.slice(2, l.indexOf(" scales"))).sort(), ["RCP: cyclone damage", "SSP: cyclone damage"], "c036: the two cyclone flags apply to 9 of 12 assets");
  ok(joined(pdf).includes(`${COUNTS_NOTE}${STAR_NOTE}`), "c036: the counts note explains the star");
  eq(flagList(await pdfOf(partFilled)).lines, expected(partFilled).lines, "c036: an asset that is not located is in neither the counts nor the total");

  // made results: every note taken away, then one added back
  const bare = structuredClone(full);
  for (const a of bare.assets) for (const z of Object.values(a.scores)) for (const s of Object.values(z)) if (s) delete s.notes;
  const withNote = (note, cells) => {
    const r = structuredClone(bare);
    for (const [asset, hazard, views] of cells) for (const v of views) {
      const s = r.assets[asset].scores[hazard][v];
      if (s) s.notes = [note];
    }
    return r;
  };
  const future = HORIZONS.filter((h) => h.family).map((h) => h.id), every = HORIZONS.map((h) => h.id);
  const unstarred = async (label, result) => {
    const p = await pdfOf(result);
    eq([labels(p).length, starred(p), flagList(p).lines, flagList(p).after.startsWith(NONE), joined(p).includes(STAR_NOTE), joined(p).includes(COUNTS_NOTE)], [14, [], [], true, false, true], `c036 ${label}: no star, no star sentence, and the "No view on page 1" text`);
  };
  await unstarred("notes removed", bare);
  await unstarred("the 1 km map note in every view", withNote("River flood: the 1 km Aqueduct map is used here (a made reason)", [[0, "river_flood", every]]));
  await unstarred("the scenario order note in every view", withNote("Rainfall: scored lower than under SSP2-4.5 (made)", [[0, "precipitation_change", every]]));
  const six = KEYS.slice(1).map((v) => HORIZON[v].short).join("; ");
  for (const [label, note, hazard] of [["the 90 m note", BORROWED[11], "river_flood"], ["the fire weather note", BORROWED[6], "wildfire"]]) {
    const p = await pdfOf(withNote(note, [[0, hazard, future]]));
    eq([starred(p), flagList(p).lines], [KEYS.slice(1).map((v) => HORIZON[v].label), [`* ${note} (1 of 12 assets): ${six}`]], `c036 ${label} on one asset: the six future rows, not Today, and one line`);
  }
  const two = await pdfOf(withNote(BORROWED[1], [[0, "river_flood", ["ssp585_2050"]], [0, "coastal_flood", ["ssp585_2050"]], [1, "river_flood", ["ssp585_2050"]]]));
  eq([starred(two), flagList(two).lines], [["2050, SSP5-8.5"], [`* ${BORROWED[1]} (2 of 12 assets): 2050 SSP5-8.5`]], "c036: one note on two hazards of one asset and one of another counts 2");
}

// ---------------------------------------------------------------- 6. page 1
{
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const M = 36, W = 841.89 - 2 * M;
  const big = structuredClone(full);
  for (const p of Object.values(big.summary.pv)) { p.value_2050 *= 1000; p.climate_value_2050 *= 1000; }
  for (const [label, result, image, listed] of [["without a picture", full, null, 8], ["with a picture", full, JPEG, 6], ["with a picture and values in billions", big, JPEG, 5]]) {
    const p1 = (await pdfOf(result, image))[0], end = M + (image ? W * 0.5 : W * 0.62);
    eq(p1.filter((q) => /; damage /.test(q.s)).length, listed, `c036 ${label}: ${listed} most exposed assets listed`);
    const header = p1.find((q) => q.s === "Downtime days (sum)"), note = p1.find((q) => q.s.startsWith(COUNTS_NOTE));
    ok(header && header.x + bold.widthOfTextAtSize(header.s, 7.5) <= end, `c036 ${label}: the downtime header ends inside its column`);
    ok(note && note.s === `${COUNTS_NOTE}${STAR_NOTE}` && note.x + regular.widthOfTextAtSize(note.s, 6.5) <= end, `c036 ${label}: the counts note is one line inside the table`);
  }
}
