// c186: flood downtime is Hazus's time to full restoration, and the outputs that print the days say so. Spec: Climate/specs/c186
// (Test plan 1 to 6). Wording only: no number the engine returns changes. Its own file (c096); every text is written out here.
import { inflateRawSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { PDFDocument, PDFArray, decodePDFRawStream } from "pdf-lib";
import { chartBubbles, chartTextW, DOWNTIME_NOTE } from "../../src/charts.js";
import { BASIS_NOTE, csvClosing, toCsv, xlsxSheets } from "../../src/exports.js";
import { buildPdf, FIGURES, hazardPdfModel } from "../../src/report.js";
import { reportText } from "../../src/text.js";
import { buildZip } from "../../src/zipexport.js";
import { METHOD, screenPortfolio, buildResult } from "../../src/screen.js";
import { Reader } from "../../src/grids.js";
import { assetClass, floodDowntimeDays, floodImpact } from "../../src/impacts.js";
import { LINKS, REPORT } from "../../src/config.js";
import cardHtml from "../../src/app.generated.js";
import * as check from "./check.mjs";

// The test runner shows only the end of the output, so this file's failures are printed again at exit.
const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); check.ok(c, m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)?.slice(0, 600)}, want ${JSON.stringify(b)?.slice(0, 600)}`);
process.on("exit", () => { if (fails.length) console.log(`c186 FAILURES (${fails.length}):\n${fails.slice(0, 8).join("\n")}`); });

const { env, res } = await check.sample();
const full = res.full;
const URL_ = "https://example";
const times = (hay, needle) => hay.split(needle).length - 1;
const FLOODS = ["river_flood", "coastal_flood"];

// ---------------------------------------------------------------- 1. the two texts, word for word
const METHOD_END = "(a typical labour share of revenue). Flood downtime is the time to full restoration, not days closed: a building may be used, or trade, before then, and operations lost still counts every one of those days, net of recapture. Days affected by a flood count only the days the water is assumed to stay (3 for rivers, 1 for coasts), times the yearly chance of a flood.";
const NOTE = "Downtime for floods is the time to full restoration (repair, drying out, permits and waiting for a contractor), not days closed: a building may be used, or trade, before then. Disruption counts every one of those days, less any output assumed to be made up later. Downtime for cyclones and wildfire is a recovery time read from the damage.";
ok(METHOD.impacts.endsWith(METHOD_END), `c186: METHOD.impacts ends with the two sentences on restoration and days affected: ${METHOD.impacts.slice(-400)}`);
eq(DOWNTIME_NOTE, NOTE, "c186: the shared note is the spec's, word for word");
ok(![METHOD.impacts, DOWNTIME_NOTE].some((t) => t.includes(String.fromCharCode(0x2014))), "c186: no em dash in either text");

// ---------------------------------------------------------------- 2. the note, once, where there is no method text
{
  const md = reportText(full);
  eq([times(md, NOTE), md.split("\n").includes(NOTE)], [1, true], "c186: the text report has the note once, on a line of its own");
  ok(md.indexOf(NOTE) < md.indexOf("## Portfolio by scenario and horizon"), "c186: the text report's note is above both tables");
  eq([times(res.text, NOTE), res.text.split("\n").includes(NOTE)], [1, true], "c186: the short text has the note once, on a line of its own");
  ok(res.text.indexOf("Highest in 2050") >= 0 && res.text.indexOf("Highest in 2050") < res.text.indexOf(NOTE), "c186: after the assets whose downtime days it explains");
  const none = buildResult(await screenPortfolio([{ ref: "X1", name: "Nowhere" }], env, {}), "2026-12-03");
  eq([none.full.summary.located, times(none.text, NOTE)], [0, 0], "c186: no note in the short text when no asset is located");
  eq([times(toCsv(full, URL_), NOTE), csvClosing(full).includes(`which are shown but not counted. ${NOTE} ${BASIS_NOTE}`)], [1, true], "c186: the CSV has the note once, before the basis sentence");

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
  const one = { ...full, assets: full.assets.slice(0, 1) };
  const zipped = unz((await buildZip({ result: one, reader: new Reader(env), image: null, reportId: "TESTTESTTESTTEST", info: REPORT, links: LINKS })).bytes);
  const readme = Object.entries(zipped).find(([n]) => n.endsWith("/README.txt"))[1];
  eq(times(readme, NOTE), 1, "c186: the ZIP's README has the note once");
}

// ---------------------------------------------------------------- 3. labels
{
  const sheet = xlsxSheets(full, URL_).find((s) => s.name === "Impacts").xml;
  eq((sheet.match(/<c r="H1"[^>]*><is><t[^>]*>([^<]*)<\/t>/) || [])[1], "Downtime days a year (floods: to full restoration)", "c186: Excel Impacts, column H");

  const labels = (h) => FIGURES[h].map((c) => c.label);
  for (const h of FLOODS) {
    eq([labels(h).includes("Restoration days a year"), labels(h).includes("Downtime days a year")], [true, false], `c186: the ${h} PDF says restoration days`);
  }
  for (const h of ["tropical_cyclone", "wildfire"]) {
    eq([labels(h).includes("Downtime days a year"), labels(h).some((l) => /restoration/i.test(l))], [true, false], `c186: the ${h} PDF keeps downtime`);
  }
  const at = full.assets.find((a) => a.scores);
  const figures = hazardPdfModel(full, at, "river_flood").figures;
  const col = figures.columns.indexOf("Restoration days a year");
  ok(col >= 0 && figures.rows.every((r) => r.cells[col] === (at.scores.river_flood[r.view]?.impact?.downtime_days ?? 0).toFixed(1)), "c186: the relabelled column still holds the downtime days");

  const doc = await PDFDocument.load(await buildPdf({ result: full, image: null, reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: URL_ }));
  const words = doc.getPages().map((p) => {
    const c = p.node.Contents();
    const streams = c instanceof PDFArray ? c.asArray().map((r) => doc.context.lookup(r)) : [c];
    const body = streams.map((s) => Buffer.from(decodePDFRawStream(s).decode()).toString("latin1")).join("\n");
    return [...body.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)].map((m) => Buffer.from(m[1], "hex").toString("latin1")).join(" ");
  }).join(" ");
  ok(words.includes("downtime (floods: to full restoration) and working days lost to heat"), "c186: the portfolio PDF says so above its asset table");

  const chart = chartBubbles(full, "ssp585_2050");
  const TITLE = "Downtime (floods: to full restoration) + working days lost to heat, days a year";
  const title = chart.items.find((i) => i.t === "text" && i.text === TITLE);
  ok(!!title, "c186: the damage and disruption chart's axis names its two parts");
  ok(title && title.x >= 0 && title.x + chartTextW(title.text, title.size) <= chart.w - 14, "c186: the axis title fits between the left edge and the right margin");
  const tips = chart.items.filter((i) => i.t === "circle").map((i) => i.tip);
  ok(tips.length > 0 && tips.every((t) => /, downtime [\d.]+ days \(floods: to full restoration\), heat [\d.]+ working days lost/.test(t)), `c186: every bubble's tooltip says what its downtime is: ${tips[0]}`);
}

// ---------------------------------------------------------------- 4. no field or column is renamed
{
  const head = toCsv(full, URL_).split("\r\n")[0].split(",");
  ok(head.includes("Downtime days a year"), "c186: the CSV's column keeps its name");
  const a = full.assets.find((x) => x.overall);
  ok("downtime_days" in a.risk.per.today && "downtime_days" in full.summary.by_horizon.today, "c186: the full result keeps downtime_days");
  ok("downtime_days_a_year" in res.compact.assets.find((x) => x.overall), "c186: the compact result keeps downtime_days_a_year");
}

// ---------------------------------------------------------------- 5. the words against the engine
{
  const r12 = (v) => Math.round(v * 1e9) / 1e9;
  // the spec's worked example: P12's coast as read before c283, defences to 1 in 100, 1.3 m at 100 years and 1.4 m at 1,000
  const P12 = (duration) => floodImpact([1.1, 1.2, 1.2, 1.2, 1.3, 1.4], { cls: assetClass("Warehouse"), region: "AS", protection: 100, duration });
  eq([r12(P12(1).downtime_days), r12(P12(1).days_affected), r12(P12(3).days_affected)], [6.688, 0.01, 0.03], "c186: restoration days, and days affected as the water's days times the yearly chance");

  // the figures METHODOLOGY section 5 quotes beside the two surveys, and in the paragraph above them
  const days = (type, depth) => Math.round(floodDowntimeDays(depth, assetClass(type), 0));
  const net = (type, depth) => Math.round(floodDowntimeDays(depth, assetClass(type), 0) * (1 - assetClass(type).recapture));
  eq([days("Office", 2), days("Shop", 2), days("Warehouse", 2), net("Office", 2), net("Shop", 2), net("Warehouse", 2)], [562, 669, 669, 56, 87, 87], "c186: office, shop and warehouse at 2 m, and after recapture");
  eq([days("Office", 2.4), days("Shop", 2.4), days("Warehouse", 2.4)], [730, 730, 730], "c186: the 24-month cap from 2.4 m");
  eq([days("House", 0.6), days("House", 1), days("House", 1.19), days("House", 0.3)], [380, 380, 380, 190], "c186: a home");
  eq(r12(floodDowntimeDays(0.3, assetClass("Office"), 0) / 30.4), 7, "c186: an office at 0.3 m is given 7 months");
  const doc = readFileSync(new URL("../../docs/METHODOLOGY.md", import.meta.url), "utf8").replace(/\s+/g, " ");
  eq(["**They are not days closed.**", "is given 7 months of restoration each time", "an office 562 days and a shop or warehouse 669", "56 and 87 of those days count as lost",
    "24-month cap, 730 days", "a home 380 days from 0.6 m to just under 1.2 m of water, and 190 at 0.3 m", "10.5194/nhess-26-163-2026", "10.59490/jcrfr.2023.0009"].filter((s) => !doc.includes(s)), [], "c186 METHODOLOGY: section 5 and the references");
  ok(!doc.includes("upper central estimate") && !doc.includes("upper-side figure"), "c186 METHODOLOGY: flood operations lost is not called too high or too low");
}

// ---------------------------------------------------------------- 6. the card that is served
{
  ok(cardHtml.includes(`const DOWNTIME_NOTE = ${JSON.stringify(NOTE)};`), "c186: src/app.generated.js holds the note (run build:widget)");
  const fnSrc = (name) => (cardHtml.match(new RegExp(`^  function ${name}\\(.*\\}$`, "m")) || cardHtml.match(new RegExp(`^  function ${name}\\([^]*?^  \\}$`, "m")) || [""])[0];
  const FNS = ["esc", "whyNot", "chip", "chipLabel", "horizon", "scenLabel", "fmtN", "fmtP", "fmtD", "hz", "sortedAssets", "summaryHtml", "tableHtml", "detailHtml", "hazardPdfLine"];
  eq(FNS.filter((n) => !fnSrc(n)), [], "c186 card: the functions under test were found");
  const S = { result: full, horizon: "ssp245_2050", fam: "ssp", scen: { ssp: "245", rcp: "45" }, view: "impacts", sort: { key: "overall", dir: -1 }, sel: null, hp: { busy: null, status: "", error: false, url: {}, last: null, key: null } };
  const CFG = { bands: full.bands, hazards: full.hazards, horizons: full.horizons, years: full.years, scenarios: full.scenarios, families: full.families };
  const card = new Function("S", "CFG", "BANDS", "HZ", "MONEY", "DOWNTIME_NOTE", `${FNS.map(fnSrc).join("\n")}\nreturn { esc, summaryHtml, tableHtml, detailHtml };`)(S, CFG, [null, ...full.bands], full.hazards, full.money_hazards, DOWNTIME_NOTE);

  ok(/downtime [\d.<]+ days \(floods: to full restoration\) and [\d.<]+ working days lost to heat/.test(card.summaryHtml()), "c186 card: the summary line");
  const table = card.tableHtml();
  eq(times(table, card.esc(NOTE)), 1, "c186 card: the note under the impacts table");
  ok(table.indexOf("</table>") < table.indexOf("Expected annual damage as a share of value") && table.indexOf("Expected annual damage as a share of value") < table.indexOf(card.esc(NOTE)), "c186 card: after the table's hint");
  S.view = "scores";
  eq(times(card.tableHtml(), card.esc(NOTE)), 0, "c186 card: not under the scores table, which prints no days");

  // one row of an asset's detail for each hazard that has downtime
  const rowOf = (a, h) => { S.sel = a.i; return card.detailHtml().split("<tr><td><strong>").find((part) => part.startsWith(`${card.esc(full.hazards.find((z) => z.id === h).label)}</strong>`)) || ""; };
  for (const h of [...FLOODS, "tropical_cyclone", "wildfire"]) {
    const a = full.assets.find((x) => x.scores?.[h]?.[S.horizon]?.impact?.downtime_days != null);
    ok(!!a, `c186 card: a sample asset has ${h} downtime`);
    if (!a) continue;
    const row = rowOf(a, h);
    if (FLOODS.includes(h)) ok(/downtime to full restoration [\d.<]+ days a year/.test(row), `c186 card: the ${h} row says to full restoration`);
    else ok(/downtime [\d.<]+ days a year/.test(row) && !/restoration/.test(row), `c186 card: the ${h} row keeps downtime`);
  }
}
