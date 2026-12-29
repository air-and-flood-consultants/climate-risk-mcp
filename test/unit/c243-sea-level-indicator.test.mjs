// c243: sea level rise is an indicator, scored and shown and not counted in the overall score (AFC's choice, 26 December
// 2026). Its score reads the same coastal flood map as coastal flooding, with lower cuts. Spec: Climate/specs/c243 (Test
// plan 1 to 7), with the orchestrator's conditions 1 ("no counted hazard above Low") and 7 (both indicator rows say so).
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { inflateSync, inflateRawSync } from "node:zlib";
import { HAZARDS, overall, scoreLocation, noMoneyText, noTodayText, FLOOD_DEPTH_BANDS_M, SEA_LEVEL_DEPTH_BAND_M } from "../../src/hazards.js";
import { assetClass, FLOOD_RPS } from "../../src/impacts.js";
import { METHOD, buildResult, summarise, noteOrder } from "../../src/screen.js";
import { HORIZONS, REPORT } from "../../src/config.js";
import { reportText } from "../../src/text.js";
import { buildPdf, buildHazardPdf, hazardPdfModel } from "../../src/report.js";
import { toCsv, toXlsx, csvClosing } from "../../src/exports.js";
import { PAGES } from "../../src/pages.js";
import { appHtml } from "../../src/tool.js";
import { chartHazardBars } from "../../src/charts.js";
import { mapWindow, hazardMapDraw, NoView } from "../../src/maprender.js";
import { Reader, GRIDS } from "../../src/grids.js";
import * as check from "./check.mjs";

// The test runner shows only the end of the output, so this file's failures are printed again at exit.
const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); check.ok(c, m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)?.slice(0, 600)}, want ${JSON.stringify(b)?.slice(0, 600)}`);
process.on("exit", () => { if (fails.length) console.log(`c243 FAILURES (${fails.length}):\n${fails.slice(0, 10).join("\n")}`); });

const { env, run, res, A } = await check.sample();
const full = res.full;
const located = run.assets.filter((a) => a.location);
const FUTURE = HORIZONS.filter((h) => h.family);
const INDICATORS = ["temperature_rise", "sea_level_rise"];

// ---------------------------------------------------------------- 1. overall() on hand-built scores, one view
const V = "ssp585_2100";
const mk = (given) => Object.fromEntries(HAZARDS.map((z) => [z.id, given[z.id] == null ? {} : { [V]: { score: given[z.id] } }]));
const shape = (o) => [o.score, o.drivers, o.chronic, o.high_count];
eq(shape(overall(mk({ sea_level_rise: 3, coastal_flood: 2, precipitation_change: 2 }))[V]), [2, [], 2, 0], "c243 overall: sea level 3 over coastal 2 and rainfall 2 leaves the asset Low, with no drivers");
eq(shape(overall(mk({ sea_level_rise: 5, coastal_flood: 5 }))[V]), [5, ["coastal_flood"], null, 1], "c243 overall: beside coastal 5, sea level 5 is neither a driver nor in the High count");
eq(shape(overall(mk({ sea_level_rise: 5, coastal_flood: 4, drought: 4 }))[V]), [4, ["coastal_flood", "drought"], 4, 2], "c243 overall: sea level 5 does not set the score over coastal 4 and drought 4");
eq([overall(mk({ sea_level_rise: 4 }))[V].score, overall(mk({ sea_level_rise: 4 }))[V].high_count], [null, 0], "c243 overall: sea level 4 alone gives no score and no High count");

// ---------------------------------------------------------------- 2. exactly two indicators, everywhere the list goes
eq(HAZARDS.filter((z) => z.indicator).map((z) => z.id), INDICATORS, "c243: the indicators are temperature rise and sea level rise");
eq(full.hazards.filter((z) => z.indicator).map((z) => z.id), INDICATORS, "c243: the full result carries both");
const card = appHtml("https://x"), cfg = card.match(/window\.__AFC__ = (\{[^\n]*\});/);
eq((cfg ? JSON.parse(cfg[1]).hazards : []).filter((z) => z.indicator).map((z) => z.id), INDICATORS, "c243: the card's hazard list carries both");

// ---------------------------------------------------------------- 3. the 12 samples against overall() without this change
// A copy of main's overall() before c243: temperature rise left out, sea level rise counted.
const before = (scores) => {
  const out = {};
  const maxOf = (h, type) => {
    let best = null; const drivers = [];
    for (const z of HAZARDS) {
      if (z.id === "temperature_rise" || (type && z.type !== type)) continue;
      const s = scores[z.id]?.[h.id]?.score;
      if (s == null) continue;
      if (best == null || s > best) { best = s; drivers.length = 0; }
      if (s === best) drivers.push(z.id);
    }
    return { best, drivers };
  };
  for (const h of HORIZONS) {
    const all = maxOf(h);
    out[h.id] = { score: all.best, drivers: all.best >= 3 ? all.drivers : [], acute: maxOf(h, "acute").best, chronic: maxOf(h, "chronic").best,
      high_count: HAZARDS.filter((z) => z.id !== "temperature_rise" && (scores[z.id]?.[h.id]?.score || 0) >= 4).length };
  }
  for (const h of HORIZONS) if (h.family) out[h.id].worse_than_today = (out[h.id].acute || 0) > (out.today.acute || 0);
  return out;
};
const moved = [];
for (const a of located) {
  const was = before(a.scores);
  eq(a.overall.today, was.today, `c243 ${a.ref}: today's overall is as before`);
  for (const h of FUTURE) {
    const o = a.overall[h.id], p = was[h.id], sea = a.scores.sea_level_rise[h.id]?.score || 0;
    const rest = Math.max(...HAZARDS.filter((z) => !z.indicator).map((z) => a.scores[z.id][h.id]?.score || 0));
    eq([o.acute, o.worse_than_today], [p.acute, p.worse_than_today], `c243 ${a.ref} ${h.id}: acute maximum and "worse than today" are as before`);
    eq(o.score, sea > rest ? p.score - 1 : p.score, `c243 ${a.ref} ${h.id}: the score falls only where sea level rise was the only top score, and by one band`);
    eq(o.high_count, p.high_count - (sea >= 4 ? 1 : 0), `c243 ${a.ref} ${h.id}: the High count leaves sea level rise out`);
    if (o.score !== p.score) moved.push(`${a.ref} ${h.id}`);
  }
}
// (c283: Jakarta's coastal depth in the 2030 views is now 1.3 m, under the 1.5 m of band 5, so sea level rise was its only top score)
eq(moved, [...["ssp126_2030", "ssp126_2050", "ssp126_2100", "ssp245_2030", "ssp585_2030", "rcp26_2030", "rcp26_2050", "rcp26_2100", "rcp45_2030", "rcp85_2030"].map((h) => `P02 ${h}`),
  ...["ssp126_2030", "ssp245_2030", "ssp585_2030", "rcp26_2030", "rcp45_2030", "rcp85_2030"].map((h) => `P12 ${h}`)],
  "c243: the 16 sample views that move, at Rotterdam and Jakarta");
eq(HORIZONS.map((h) => A.P02.overall[h.id].score).join(""), "2222233234222233234", "c243: Rotterdam's overall scores, today then the 18 future views");

// ---------------------------------------------------------------- 4. why a fall is at most one band: S is never above C + 1
eq([FLOOD_DEPTH_BANDS_M, SEA_LEVEL_DEPTH_BAND_M], [{ 4: 0.5, 5: 1.5 }, 1.0], "c243: the depth cuts of coastal flooding and of sea level rise");
const CTX = { cls: assetClass("Office"), region: "EU", protRiv: 0, protCoast: 0 };
const ring = (wet) => Object.fromEntries(GRIDS.flood.layers.map((l) => [`coast_${l}`, wet ? 1 : 0]));
const pair = (d, near, far) => {
  const coast = Object.fromEntries(GRIDS.flood.layers.map((l) => [l, FLOOD_RPS.map(() => d)]));
  const s = scoreLocation({ tas_hist: 10 }, { r: {}, c: coast }, ring(near), ring(far), CTX);
  return [s.coastal_flood.ssp245_2050.score, s.sea_level_rise.ssp245_2050.score];
};
// depth at the site (m), water within about 1 km, within about 10 km -> coastal flooding score, sea level rise score
for (const [d, near, far, want] of [[1.5, 1, 1, [5, 5]], [1.4, 1, 1, [4, 5]], [1.0, 1, 1, [4, 5]], [0.9, 1, 1, [4, 4]], [0.5, 1, 1, [4, 4]],
  [0.4, 1, 1, [3, 4]], [0, 1, 1, [2, 3]], [0, 0, 1, [1, 2]], [0, 0, 0, [1, 1]]]) {
  const got = pair(d, near, far);
  eq(got, want, `c243 coastal and sea level scores at ${d} m (1 km ${near}, 10 km ${far})`);
  ok(got[1] <= got[0] + 1, `c243: sea level rise is at most one band above coastal flooding at ${d} m`);
}

// ---------------------------------------------------------------- 5. no sea level rise score object changes
// Saved from main 959cfea in the build's step 0: the 18 future scores, and the first 10 hex digits of the SHA-256 of the JSON
// of the asset's sea level rise scores (all 19 views: score, text, value, msl_m, notes). P12 recorded again under c283: its
// scores are the same, and `value`, the coastal depth at the asset, is now the mean of the wet squares round it.
const SEA = {
  P01: ["1", "a1b8ee5121"], P02: ["3", "1f1a8ebec4"], P03: ["2", "b0e84b71de"], P04: ["1", "ff5cb2d8be"], P05: ["1", "95cd923f11"], P06: ["2", "1628cad497"],
  P07: ["2", "a58a232383"], P08: ["2", "d234397250"], P09: ["2", "b43dfd9491"], P10: ["2", "dd8e524cbd"], P11: ["1", "8d7753af26"], P12: ["5", "ad4b68f42a"],
};
for (const a of located) {
  const got = [FUTURE.map((h) => a.scores.sea_level_rise[h.id]?.score).join(""), createHash("sha256").update(JSON.stringify(a.scores.sea_level_rise)).digest("hex").slice(0, 10)];
  eq(got, [SEA[a.ref][0].repeat(18), SEA[a.ref][1]], `c243 ${a.ref}: the sea level rise scores are main's`);
}

// ---------------------------------------------------------------- 6. the card's "Main hazards" keeps three names
const src = readFileSync(new URL("../../src/app.html", import.meta.url), "utf8");
const fnSrc = (name) => (src.match(new RegExp(`^  function ${name}\\([^]*?^  \\}$`, "m")) || [""])[0];
const esc = (s) => String(s);
const hzOf = (r) => (id) => r.hazards.find((z) => z.id === id);
const horizonOf = (id) => HORIZONS.find((h) => h.id === id);
const bandList = [null, ...full.bands];
const summaryHtml = new Function("S", "BANDS", "horizon", "hz", "esc", "fmtN", "fmtP", "fmtD", `${fnSrc("summaryHtml")}\nreturn summaryHtml();`);
const mainHazards = (r, view) => {
  const html = summaryHtml({ result: r, horizon: view }, bandList, horizonOf, hzOf(r), esc, String, String, String);
  const m = html.match(/ Main hazards: (.*?)\.<\/div>/);
  return m ? m[1].split(", ").map((t) => t.replace(/ \(\d+\)$/, "")) : [];
};
const counted = HAZARDS.filter((z) => !z.indicator);
for (const h of HORIZONS) {
  const high = counted.filter((z) => located.some((a) => (a.scores[z.id][h.id]?.score || 0) >= 4)).length;
  const names = mainHazards(full, h.id);
  eq(names.length, Math.min(3, high), `c243 ${h.id}: "Main hazards" has three names where three counted hazards have a High site`);
  ok(!names.includes("Sea level rise") && !names.includes("Temperature rise"), `c243 ${h.id}: "Main hazards" names no indicator`);
}
// Both indicators High everywhere and three counted hazards High at one site: the list must still reach all three.
const crowd = located.map((a, i) => ({ ...a, scores: Object.fromEntries(HAZARDS.map((z) => [z.id, Object.fromEntries(HORIZONS.map((h) =>
  [h.id, { score: z.indicator ? 5 : i === 0 && ["river_flood", "wildfire", "drought"].includes(z.id) ? 4 : 1 }]))])) }));
const crowded = summarise(crowd);
eq(crowded.by_horizon[V].top_hazards.length, 5, "c243: the summary keeps three hazards and one more for each indicator");
eq(mainHazards({ ...full, summary: crowded }, V), ["River flooding", "Wildfire", "Drying and drought"], "c243: with both indicators first, the card still names three counted hazards");

// ---------------------------------------------------------------- 7. the words
const LIMIT = "Temperature rise, rainfall change and drought are scored as changes from 1995-2014. Sea level rise is scored by where the site stands in the coastal flood map of that view, with the local rise beside it for information; it is not a score of the change, and it is not counted in the overall score, because coastal flooding already scores the same map. None of the four is converted into money, apart from their effect on flooding and heat.";
const SCALE_END = "leaving out two indicators, which are scored and shown but not counted: temperature rise (background warming) and sea level rise (where the site stands in the coastal flood map of that view, which coastal flooding already scores).";
const TEXT_TODAY = "Warming, rainfall and drought are changes from 1995-2014, so they have no score today (-). Sea level is where the asset stands in the coastal flood map of a future view, not a change, and has no score today either. Warming and sea level are not counted in the overall score.";
const SEA_MONEY = "Shown for information; not counted in the overall score and not converted to money";
const WARM_MONEY = "Shown as a change; not counted in the overall score and not converted to money";
const OLD_MONEY = "Shown as a change; not converted to money";
const SEA_NO_TODAY = "read from the future coastal flood maps; for today see coastal flooding";
const OLD_NO_TODAY = "changes are measured from 1995-2014";
const byId = (id) => HAZARDS.find((z) => z.id === id);
eq(["sea_level_rise", "temperature_rise", "precipitation_change", "drought"].map((id) => noMoneyText(byId(id))), [SEA_MONEY, WARM_MONEY, OLD_MONEY, OLD_MONEY], "c243: what the tables say of money for the four chronic hazards");
ok(HAZARDS.filter((z) => z.impact).every((z) => noMoneyText(z) === z.impact), "c243: a hazard with an impact keeps its own words");
eq(["sea_level_rise", "temperature_rise", "precipitation_change", "drought"].map((id) => noTodayText(byId(id))), [SEA_NO_TODAY, OLD_NO_TODAY, OLD_NO_TODAY, OLD_NO_TODAY], "c243: why each chronic hazard has no Today view");

ok(METHOD.scale.endsWith(SCALE_END), "c243: the method's scale sentence names both indicators");
eq(METHOD.limits[9], LIMIT, "c243: the limit on the chronic hazards says what the sea level score is, in the same place");
ok(res.compact.note.endsWith("Temperature rise and sea level rise are shown in the card but not counted in the overall score or in high_hazards_2050_ssp585."), "c243: the short summary's note");
ok(res.compact.assets.every((a) => !(a.high_hazards_2050_ssp585 || []).includes("Sea level rise")) && A.P12.scores.sea_level_rise.ssp585_2050.score >= 4,
  "c243: high_hazards_2050_ssp585 leaves sea level rise out, at Jakarta too");

const md = reportText(full);
ok(md.includes("leaving out temperature rise and sea level rise (shown as indicators). "), "c243: the text report's opening");
ok(md.includes(TEXT_TODAY), "c243: the text report's sentence on hazards with no score today");

const csvEnd = "leaving out temperature rise (Warming) and sea level rise (Sea level), which are shown but not counted.";
ok(csvClosing(full).includes(csvEnd) && toCsv(full, "https://example").includes(csvEnd), "c243: the CSV's closing line");

const pdfText = (bytes) => {
  const buf = Buffer.from(bytes), latin = buf.toString("latin1");
  let t = "";
  for (const m of latin.matchAll(/stream\r?\n/g)) {
    const end = latin.indexOf("endstream", m.index + m[0].length);
    let raw; try { raw = inflateSync(buf.subarray(m.index + m[0].length, end)); } catch { continue; }
    for (const s of raw.toString("latin1").matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)) t += Buffer.from(s[1], "hex").toString("latin1");
  }
  return t.replace(/\s+/g, "");
};
const flat = (s) => s.replace(/\s+/g, "");
const pdfArgs = { image: null, reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: "https://example" };
ok(pdfText(await buildPdf({ result: full, ...pdfArgs })).includes(flat("leaving out temperature rise and sea level rise (shown as indicators)")), "c243: the portfolio PDF's opening paragraph");

const why = (hazard) => hazardPdfModel(full, full.assets[1], hazard).grid[0].cells[0].why;
eq([why("sea_level_rise"), why("drought")], [`No Today score: ${SEA_NO_TODAY}`, `No Today score: ${OLD_NO_TODAY}`], "c243: the hazard PDF's Today cell");
const seaPdf = pdfText(await buildHazardPdf({ result: full, asset: full.assets[1], hazard: "sea_level_rise", maps: [null, null], reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: "https://example" }));
ok(seaPdf.includes(flat(`No Today score: ${SEA_NO_TODAY}`)), "c243: the sea level PDF prints the whole line, not cut off");
ok(seaPdf.includes(flat(LIMIT)), "c243: the sea level PDF prints the limit");

const unzip = (bytes) => {
  const b = Buffer.from(bytes);
  let eo = b.length - 22; while (b.readUInt32LE(eo) !== 0x06054b50) eo--;
  let off = b.readUInt32LE(eo + 16), all = "";
  for (let k = 0; k < b.readUInt16LE(eo + 10); k++) {
    const m = b.readUInt16LE(off + 10), cs = b.readUInt32LE(off + 20), nl = b.readUInt16LE(off + 28), lo = b.readUInt32LE(off + 42);
    const ds = lo + 30 + b.readUInt16LE(lo + 26) + b.readUInt16LE(lo + 28), data = b.subarray(ds, ds + cs);
    all += (m === 8 ? inflateRawSync(data) : data).toString("utf8");
    off += 46 + nl + b.readUInt16LE(off + 30) + b.readUInt16LE(off + 32);
  }
  return all;
};
const xlsx = unzip(await toXlsx(full, "https://example"));
ok(xlsx.includes(`>${SEA_MONEY}<`) && xlsx.includes(`>${WARM_MONEY}<`) && xlsx.includes(`>${OLD_MONEY}<`), "c243: the Excel hazard table");

const method = PAGES.method.replace(/\s+/g, " ");
ok(method.includes(`<small>${SEA_MONEY}</small>`) && method.includes(`<small>${WARM_MONEY}</small>`), "c243: the methodology page's hazard table");
ok(method.includes("it put all 12 sites of the sample portfolio in its top band.</p> <p>Sea level rise is also shown and left out. Its score reads the same coastal flood map as coastal flooding, often one band higher, so counting both scored the same water twice. This too is AFC's choice (December 2026), not taken from a published method.</p>"),
  "c243: the methodology page says why, after the paragraph on temperature rise");
ok(method.includes(SCALE_END) && method.includes(LIMIT), "c243: the methodology page has the scale sentence and the limit");

const doc = readFileSync(new URL("../../docs/METHODOLOGY.md", import.meta.url), "utf8");
const docRow = (label) => doc.split("\n").find((l) => l.startsWith(`| **${label}** |`)) || "";
ok(docRow("Sea level rise").includes(`| ${SEA_MONEY} |`) && docRow("Temperature rise").includes(`| ${WARM_MONEY} |`) && docRow("Drying and drought").includes(`| ${OLD_MONEY} |`),
  "c243: METHODOLOGY's hazard table");
ok(doc.includes(`- ${LIMIT}`) && doc.includes("The band is not counted in the overall score (section 5)."), "c243: METHODOLOGY's limit and known weak spot");
const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");
for (const label of ["Temperature rise", "Sea level rise"])
  ok((readme.split("\n").find((l) => l.startsWith(`| ${label} |`)) || "").includes("shown, not counted in the overall score"), `c243: the README's row for ${label}`);
for (const [name, text] of [["text report", md], ["methodology page", method], ["METHODOLOGY", doc], ["card", card]])
  ok(!text.includes("sea level) are changes"), `c243: the ${name} no longer calls sea level a change`);

const NO_LINES = { coast: [], border: [], drawn: false };
const reader = new Reader(env), who = { lat: A.P02.location.latitude, lon: A.P02.location.longitude, name: A.P02.name };
for (const [hazard, text] of [["sea_level_rise", SEA_NO_TODAY], ["drought", OLD_NO_TODAY]]) {
  const w = await mapWindow(reader, { ...who, hazard });
  let e = null;
  try { hazardMapDraw(w, NO_LINES, { ...who, hazard, view: "today" }); } catch (x) { e = x; }
  eq([e instanceof NoView, e?.message], [true, `No Today map: ${text}`], `c243: the Today map of ${hazard}`);
}
const bars = chartHazardBars(full, "today").items.filter((i) => i.t === "text" && /pick a future horizon/.test(i.text)).map((i) => i.text);
eq(bars, [...Array(3).fill("Changes from 1995-2014: pick a future horizon"), "Read from the future coastal maps: pick a future horizon"], "c243: \"Assets by hazard score\" at Today");

// The card's own functions against stand-ins: the table's tooltips and hints, the asset's detail and the map layer's line.
const tableHtml = new Function("S", "HZ", "MONEY", "sortedAssets", "chip", "esc", "hz", "fmtP", "fmtD", "fmtN", "whyNot", "DOWNTIME_NOTE", `${fnSrc("tableHtml")}\nreturn tableHtml();`);
const table = (view) => tableHtml({ horizon: view, sort: { key: "name", dir: 1 }, view: "scores", sel: null, result: full }, full.hazards, full.money_hazards,
  () => full.assets, () => "", esc, hzOf(full), String, String, String, () => "", "");
const today = table("today"), later = table("ssp245_2030");
ok(today.includes('title="Read from the future coastal flood maps: pick 2030, 2050 or 2100"') && today.includes('title="Chronic hazards are changes from 1995-2014: pick 2030, 2050 or 2100"'),
  "c243 card: the Today tooltips of sea level and of the other chronic hazards");
ok(today.includes("Warming, rainfall and drought are changes from 1995-2014, and sea level is read from the future coastal flood maps, so they have scores for 2030, 2050 and 2100 only."), "c243 card: the Today hint");
ok(later.includes("Overall is the highest hazard score, leaving out temperature rise (Warming), an indicator of background warming, and sea level rise (Sea level), which reads the coastal flood map that coastal flooding already scores."), "c243 card: the hint in a future view");
ok(later.includes(`title="${A.P02.scores.sea_level_rise.ssp245_2030.text} (not counted in the overall score)"`) && /local sea level [+-]\d/.test(A.P02.scores.sea_level_rise.ssp245_2030.text),
  "c243 card: Rotterdam's sea level cell says it is not counted, with the local rise");
const detailHtml = new Function("S", "CFG", "HZ", "chip", "chipLabel", "esc", "fmtP", "fmtD", "fmtN", "horizon", "scenLabel", "whyNot", "hazardPdfLine", `${fnSrc("detailHtml")}\nreturn detailHtml();`);
const detail = (view) => detailHtml({ result: full, sel: A.P12.i, horizon: view, fam: "ssp", scen: { ssp: "245" }, hp: { busy: null } }, { years: full.years }, full.hazards,
  () => "", () => "", esc, String, String, String, horizonOf, () => "SSP2-4.5", () => "", () => "");
ok(detail("today").includes("Read from the future coastal flood maps: pick 2030, 2050 or 2100.") && detail("today").includes("A change from 1995-2014: pick 2030, 2050 or 2100."), "c243 card: the detail rows at Today");
ok(detail("ssp245_2050").includes(`${A.P12.scores.sea_level_rise.ssp245_2050.text} (not counted in the overall score)`), "c243 card: Jakarta's detail row says sea level is not counted");
const ownLine = new Function("layKind", "hz", "lay", `${fnSrc("ownLine")}\nreturn ownLine;`);
eq(ownLine(() => "sea", () => ({ type: "chronic" }), { id: "sea_level_rise" })({}, "today"), "This layer reads the future coastal flood maps. For today, use the coastal flooding layer", "c243 card: the sea level layer at Today");
eq(ownLine(() => "clim", () => ({ type: "chronic" }), { id: "drought" })({}, "today"), "Changes are measured from 1995-2014, so there is nothing to show for Today", "c243 card: the drought layer at Today is as before");

// ---------------------------------------------------------------- where only sea level is above Low (condition 1)
// P01 with every hazard held at 2 or below and sea level rise at 3: the three places that list what drives the overall.
const raw = located.find((a) => a.ref === "P01");
const low = { ...raw, scores: Object.fromEntries(HAZARDS.map((z) => [z.id, Object.fromEntries(HORIZONS.map((h) => {
  const s = raw.scores[z.id][h.id];
  return [h.id, s ? { ...s, score: z.id === "sea_level_rise" ? 3 : Math.min(s.score, 2) } : s];
}))])) };
low.overall = overall(low.scores);
eq([low.overall.ssp585_2050.score, low.overall.ssp585_2050.drivers, low.scores.sea_level_rise.ssp585_2050.score], [2, [], 3], "c243: a Low asset beside a Medium sea level score");
const one = buildResult({ ...run, assets: [low] }, "2026-12-03");
ok(one.text.includes("(Low: no counted hazard above Low; expected damage"), "c243: \"Highest in 2050\" says no counted hazard above Low");
ok(reportText(one.full).includes("| none counted above Low |"), "c243: the text report's Main hazards cell");
ok(pdfText(await buildPdf({ result: one.full, ...pdfArgs })).includes(flat("No counted hazard above Low; damage")), "c243: the portfolio PDF's most exposed list");

// The scenario-order note (c041) still says a sea level score is lower, and no longer that the overall is.
const order = { scores: Object.fromEntries(HAZARDS.map((z) => [z.id, { ssp126_2050: { score: z.id === "sea_level_rise" ? 3 : 1 }, ssp245_2050: { score: z.id === "sea_level_rise" ? 2 : 1 } }])) };
order.overall = overall(order.scores);
noteOrder(order);
const note = order.scores.sea_level_rise.ssp245_2050.notes?.join(" ") || "";
ok(note.includes("scored lower than under") && !note.includes("overall score is lower"), "c243: the sea level order note does not speak of the overall score");
