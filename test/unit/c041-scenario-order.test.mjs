// c041: a hazard that scores lower than under the next lower scenario of the same family, for the same year, says so in that
// view's notes. No score changes. Spec: Climate/specs/c041 (Test plan 1 to 4). Its own file (c096), with no stored pin of a
// whole output (c115).
import { inflateRawSync } from "node:zlib";
import { PDFDocument, PDFArray, decodePDFRawStream } from "pdf-lib";
import { METHOD, noteOrder, screenPortfolio, buildResult } from "../../src/screen.js";
import { HAZARDS, overall, climateOf } from "../../src/hazards.js";
import { hazardPdfModel, buildHazardPdf } from "../../src/report.js";
import { toCsv, toXlsx } from "../../src/exports.js";
import { buildZip } from "../../src/zipexport.js";
import { reportText } from "../../src/text.js";
import { Reader } from "../../src/grids.js";
import { HORIZONS, HORIZON, REPORT, LINKS } from "../../src/config.js";
import { ok, eq, sample } from "./check.mjs";

const { env, rows, res, A } = await sample();

// c036 and c162 tell this note from borrowed data by these words, so they are fixed: do not reword them without both.
const WORDS = ": scored lower than under ";
const CLAUSE = ", and the overall score is lower too";
const order = (notes) => (notes ?? []).filter((n) => n.includes(WORDS));
const FUTURE = HORIZONS.filter((h) => h.family).map((h) => h.id);

// ---- test 1a: the assets and views with a note, one list for each hazard. Middle against high (SSP5-8.5, RCP8.5) is the
// spec's Evidence table; low against middle (SSP2-4.5, RCP4.5) is the build's Step 0 count. A hazard with no list has no
// order note. Whichever of c041 and c031 is built second adds the water stress list.
{
  const WANT = {
    extreme_heat: ["P07 ssp245_2030", "P07 rcp45_2030", "P11 rcp45_2030"],
    precipitation_change: [
      "P11 ssp245_2030", "P01 ssp245_2050", "P06 ssp245_2050", "P11 ssp245_2050", "P01 ssp245_2100", "P05 ssp245_2100",
      "P05 rcp45_2030", "P07 rcp45_2030", "P03 rcp45_2050", "P05 rcp45_2100", "P10 rcp45_2100",
      "P01 ssp585_2030", "P02 ssp585_2030", "P06 ssp585_2030", "P07 ssp585_2030", "P02 ssp585_2050", "P05 ssp585_2050",
      "P06 ssp585_2050", "P10 ssp585_2050", "P03 rcp85_2030",
    ],
    drought: ["P10 ssp245_2050", "P10 rcp45_2050", "P09 ssp585_2050", "P09 rcp85_2050"],
  };
  const views = new Set();
  for (const z of HAZARDS) {
    const got = res.full.assets.flatMap((a) => HORIZONS.filter((h) => order(a.scores[z.id][h.id]?.notes).length).map((h) => `${a.ref} ${h.id}`));
    eq(got.sort(), [...(WANT[z.id] ?? [])].sort(), `${z.id}: the sample views with an order note`);
    got.forEach((x) => views.add(x));
  }
  const high = [...views].filter((x) => /(ssp585|rcp85)_/.test(x));
  eq([views.size, high.length, FUTURE.length * res.full.assets.length], [26, 11, 216], "asset-views with a note: 26 of 216, 11 of them SSP5-8.5 or RCP8.5");
}

// ---- test 1b: a second route. Rules 1 and 2 worked out again from the scores, for every asset, view and hazard
{
  const LOWER = { ssp245: "ssp126", ssp585: "ssp245", rcp45: "rcp26", rcp85: "rcp45" };
  const NAME = { ssp126: "SSP1-2.6", ssp245: "SSP2-4.5", rcp26: "RCP2.6", rcp45: "RCP4.5" };
  const BAND = [null, "Very low", "Low", "Medium", "High", "Very high"];
  const wrong = [], clauseWrong = [];
  let notLast = 0, checked = 0;
  for (const a of res.full.assets) {
    const top = (view) => Math.max(...HAZARDS.filter((z) => !z.indicator).map((z) => a.scores[z.id][view]?.score ?? 0));
    for (const h of HORIZONS) {
      const [scen, year] = h.id.split("_");
      const under = LOWER[scen] ? `${LOWER[scen]}_${year}` : null;
      for (const z of HAZARDS) {
        const s = a.scores[z.id][h.id], was = under ? a.scores[z.id][under]?.score : null;
        let want = [];
        if (s?.score != null && was != null && s.score < was) {
          const clause = !z.indicator && top(h.id) < top(under) && was === top(under) ? CLAUSE : "";
          want = [`${z.label}${WORDS}${NAME[LOWER[scen]]} for the same year (${BAND[was]} there)${clause}`];
        }
        const got = order(s?.notes);
        checked++;
        if (JSON.stringify(got) !== JSON.stringify(want)) wrong.push(`${a.ref} ${z.id} ${h.id}: ${JSON.stringify(got)} vs ${JSON.stringify(want)}`);
        if (got.length && s.notes[s.notes.length - 1] !== got[0]) notLast++;
      }
      // wherever the overall score is lower than under the lower scenario, some note of the view says so, and nowhere else
      const said = HAZARDS.some((z) => order(a.scores[z.id][h.id]?.notes).some((n) => n.endsWith(CLAUSE)));
      if (said !== !!(under && top(h.id) < top(under))) clauseWrong.push(`${a.ref} ${h.id}`);
    }
  }
  eq(checked, 12 * 19 * HAZARDS.length, "the second route reads 12 assets, 19 views and every hazard");
  eq(wrong.slice(0, 5), [], `every order note is what rules 1 and 2 give from the scores (${wrong.length} differ)`);
  eq(clauseWrong.slice(0, 5), [], `the clause is on a view exactly where its overall score is lower (${clauseWrong.length} differ)`);
  eq(notLast, 0, "the order note is the last of the view's notes");
}

// ---- test 1c: the spec's three worked examples, with the figures METHODOLOGY and CHANGELOG quote
{
  const reader = new Reader(env);
  const figures = async (ref, view) => {
    const c = await reader.point("clim", A[ref].location.latitude, A[ref].location.longitude);
    const x = climateOf(c, HORIZON[view]);
    return [x.pr_pct, x.rx5_pct, x.spei_d].map((v) => Math.round(v * 100) / 100);
  };
  const rain = `Changing rainfall${WORDS}SSP2-4.5 for the same year (High there)${CLAUSE}`;
  for (const year of ["2030", "2050"]) {
    eq(order(A.P06.scores.precipitation_change[`ssp585_${year}`].notes), [rain], `P06 ${year} SSP5-8.5: the rainfall note, with the clause`);
  }
  const mm = await figures("P06", "ssp245_2050"), mh = await figures("P06", "ssp585_2050");
  eq([mm.slice(0, 2), mh.slice(0, 2)], [[26.1, 8.07], [19, 12.09]], "P06 2050: annual rainfall and wettest 5 days, SSP2-4.5 then SSP5-8.5");
  eq([A.P06.overall.ssp245_2050.score, A.P06.overall.ssp585_2050.score], [4, 3], "P06 2050: High overall under SSP2-4.5, Medium under SSP5-8.5");

  eq(order(A.P09.scores.drought.ssp585_2050.notes), [`Drying and drought${WORDS}SSP2-4.5 for the same year (Low there)`], "P09 2050 SSP5-8.5: the drought note, without the clause");
  eq([(await figures("P09", "ssp245_2050"))[2], (await figures("P09", "ssp585_2050"))[2]], [-0.13, 0.06], "P09 2050: the SPEI-12 changes");

  const p08 = A.P08.scores.precipitation_change;
  eq([p08.ssp245_2050.score, p08.ssp585_2050.score, order(p08.ssp585_2050.notes)], [2, 3, []], "P08 2050: annual rainfall falls a band but the score rises, so no note");
}

// ---- test 2: made scores through noteOrder. Every hazard scores 2 in every view unless the case says otherwise
{
  const made = (change = () => {}) => {
    const scores = Object.fromEntries(HAZARDS.map((z) => [z.id, Object.fromEntries(HORIZONS.map((h) => [h.id, { score: 2 }]))]));
    change(scores);
    return { scores, overall: overall(scores) };
  };
  const notesOf = (a) => HAZARDS.flatMap((z) => HORIZONS.flatMap((h) => (a.scores[z.id][h.id]?.notes ?? []).map((n) => `${z.id} ${h.id} ${n}`)));
  const run = (change) => { const a = made(change); noteOrder(a); return a; };
  const set = (s, hazard, view, score) => { s[hazard][view] = score === undefined ? null : { score }; };

  eq(notesOf(run()), [], "equal scores: no note");
  eq(notesOf(run((s) => { s.drought.ssp245_2050 = null; set(s, "drought", "ssp585_2050", 1); set(s, "drought", "ssp126_2050"); })), [], "no score under the lower scenario: no note");
  eq(notesOf(run((s) => { set(s, "drought", "ssp245_2050", 4); s.drought.ssp585_2050 = { score: null }; })), [], "no score in the view itself: no note");

  eq(notesOf(run((s) => set(s, "temperature_rise", "ssp245_2050", 4))).filter((n) => n.includes("ssp585")),
    [`temperature_rise ssp585_2050 Temperature rise${WORDS}SSP2-4.5 for the same year (High there)`], "temperature rise is out of order: a note, never the clause");

  const two = run((s) => { for (const z of HAZARDS) for (const h of HORIZONS) set(s, z.id, h.id, 1); set(s, "drought", "ssp245_2050", 2); });
  eq(notesOf(two), [`drought ssp585_2050 Drying and drought${WORDS}SSP2-4.5 for the same year (Low there)${CLAUSE}`], "overall 2 against 1: the clause");

  // The known silence (spec, "Where the rule is silent"): the only hazard that set the lower view's overall has no score in
  // this one, so the overall falls from 4 to 2 and there is no score to put a note on.
  const gone = run((s) => { set(s, "drought", "ssp245_2050", 4); s.drought.ssp585_2050 = null; });
  eq([gone.overall.ssp245_2050.score, gone.overall.ssp585_2050.score, notesOf(gone)], [4, 2, []], "a missing driver: no note, no clause and no error");

  const shared = ["Flood maps: a note both flood scores carry"];
  const flood = run((s) => {
    for (const id of ["river_flood", "coastal_flood"]) { set(s, id, "ssp245_2050", 3); s[id].ssp585_2050 = { score: id === "river_flood" ? 2 : 3, notes: shared }; }
  });
  eq(flood.scores.river_flood.ssp585_2050.notes, [shared[0], `River flooding${WORDS}SSP2-4.5 for the same year (Medium there)`], "a river score out of order: the old note stays, and stays first");
  ok(flood.scores.coastal_flood.ssp585_2050.notes === shared && shared.length === 1, "the coastal score's notes, which were the same array, are as they were");

  const lowest = run((s) => { set(s, "drought", "ssp245_2050", 1); set(s, "drought", "ssp585_2050", 1); });
  eq(notesOf(lowest), [`drought ssp245_2050 Drying and drought${WORDS}SSP1-2.6 for the same year (Low there)`], "only the next lower scenario is compared");

  const full = made((s) => {
    for (const z of HAZARDS) for (const h of HORIZONS) s[z.id][h.id] = { score: h.scenario === "585" || h.scenario === "85" ? 1 : 3, value: 7, text: "as it was", impact: { ead: 0.01 } };
  });
  const bare = (a) => JSON.stringify(a, (k, v) => (k === "notes" ? undefined : v));
  const before = bare(full);
  noteOrder(full);
  ok(notesOf(full).length === HAZARDS.length * 6 && bare(full) === before, "noteOrder changes no field other than notes");
}

// ---- test 3: the outputs, for P06 at 2050 SSP5-8.5
{
  const note = `Changing rainfall${WORDS}SSP2-4.5 for the same year (High there)${CLAUSE}`;
  const view = HORIZON.ssp585_2050.label, name = A.P06.name;
  const parseCsv = (text) => {
    const out = [[""]];
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i], row = out[out.length - 1];
      if (quoted) { if (c !== '"') row[row.length - 1] += c; else if (text[i + 1] === '"') { row[row.length - 1] += '"'; i++; } else quoted = false; }
      else if (c === '"') quoted = true;
      else if (c === ",") row.push("");
      else if (c === "\n") out.push([""]);
      else if (c !== "\r") row[row.length - 1] += c;
    }
    return out;
  };
  const csv = parseCsv(toCsv(res.full, "https://example"));
  const at = (t) => csv[0].indexOf(t);
  const line = csv.find((r) => r[0].replace(/^﻿/, "") === "P06" && r[at("View")] === view);
  ok(line?.[at("Notes")].split("; ").includes(note), "CSV: the note is in P06's Notes cell");

  const unzip = (bytes) => {
    const b = Buffer.from(bytes), files = {};
    const end = b.length - 22;
    let p = b.readUInt32LE(end + 16);
    for (let k = 0; k < b.readUInt16LE(end + 10); k++) {
      const method = b.readUInt16LE(p + 10), size = b.readUInt32LE(p + 20), nl = b.readUInt16LE(p + 28), off = b.readUInt32LE(p + 42);
      const start = off + 30 + b.readUInt16LE(off + 26) + b.readUInt16LE(off + 28), raw = b.subarray(start, start + size);
      files[b.toString("utf8", p + 46, p + 46 + nl)] = method === 8 ? inflateRawSync(raw) : raw;
      p += 46 + nl + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
    }
    return files;
  };
  const xlsx = unzip(await toXlsx(res.full, "https://example"));
  const rowsOf = (sheet) => xlsx[`xl/worksheets/${sheet}.xml`].toString("utf8").split("<row ").slice(1);
  const mine = (r) => r.includes(`>${name}<`) && r.includes(`>${view}<`);
  eq(rowsOf("sheet2").filter((r) => mine(r) && r.includes(note)).length, 1, "Excel, Scores sheet: the note is in P06's Notes cell");
  eq(rowsOf("sheet3").filter((r) => mine(r) && r.includes(note)).map((r) => r.includes(">Changing rainfall<")), [true], "Excel, Impacts sheet: the note is on P06's rainfall row only");

  const m = hazardPdfModel(res.full, A.P06, "precipitation_change");
  ok(m.flags.includes(`* ${note}: 2030 SSP5-8.5; 2050 SSP5-8.5`), "hazard PDF: one flag line for 2030 and 2050");
  ok(m.figures.rows.find((r) => r.view === "ssp585_2050").label.endsWith(" *") && m.grid.find((r) => r.label === "SSP5-8.5").cells[1].star, "hazard PDF: the view is starred in the grid and the figures");

  // one asset is enough for the ZIP's index
  const one = buildResult(await screenPortfolio(rows.filter((r) => r.ref === "P06"), env, {}), res.full.checked_on);
  const made = await buildZip({ result: one.full, reader: new Reader(env), image: null, reportId: "TESTTESTTESTTEST", info: REPORT, links: LINKS });
  const files = unzip(made.bytes);
  const index = parseCsv(files[Object.keys(files).find((n) => n.endsWith("/maps/index.csv"))].toString("utf8"));
  const col = (t) => index[0].indexOf(t);
  const entry = index.find((r) => r[col("hazard")] === "precipitation_change" && r[col("view")] === "ssp585_2050");
  ok(entry?.[col("notes")].split("; ").includes(note), "ZIP: maps/index.csv has the note on P06's rainfall map for 2050 SSP5-8.5");

  ok(!reportText(res.full).includes(WORDS), "the text summary does not carry the note");
}

// ---- test 4: the method sentence and the hazard PDF's star footnote
{
  const added = "A hazard can score lower under a higher scenario than under the next lower one for the same year: scores follow the data and are not put in order. Where that happens, a note says so in the asset's detail in the card, the Notes columns of the CSV and Excel files, and the hazard PDFs. IPCC AR6 projects \"no discernible differences\" in precipitation changes between SSPs in 2021-2040 (Working Group I, Chapter 4, page 556).";
  ok(METHOD.scenarios.endsWith(` ${added}`), "METHOD.scenarios ends with the c041 sentences");
  eq(METHOD.scenarios.split("the card flags these").length - 1, 1, "METHOD.scenarios still says \"the card flags these\" once");

  const stats = {};
  const bytes = await buildHazardPdf({ result: res.full, asset: A.P06, hazard: "precipitation_change", maps: [null, null], reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: "https://example", stats });
  const page = (await PDFDocument.load(bytes)).getPages()[0];
  const contents = page.node.Contents();
  const streams = contents instanceof PDFArray ? contents.asArray().map((r) => page.node.context.lookup(r)) : [contents];
  const body = streams.map((s) => Buffer.from(decodePDFRawStream(s).decode()).toString("latin1")).join("\n");
  const drawn = [...body.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)].map((x) => Buffer.from(x[1], "hex").toString("latin1"));
  const footnote = "* see Flags: borrowed data, the map used, or a figure lower than Today or than under a lower scenario.";
  ok(drawn.includes(footnote), "hazard PDF page 1: the new star footnote");
  ok(!drawn.join(" ").includes("uses data borrowed from another scenario or year; see Flags."), "hazard PDF page 1: the old footnote is gone");

  const texts = [added, footnote, ...res.full.assets.flatMap((a) => HAZARDS.flatMap((z) => HORIZONS.flatMap((h) => order(a.scores[z.id][h.id]?.notes))))];
  ok(texts.every((t) => !/—|noise|spread/i.test(t)), "no new text has an em dash or says \"noise\" or \"spread\"");
}
