// c085: a 1-in-200 event damage beside the 1-in-100. Spec: Climate/specs/c085 (test plan 1 to 12; the pinned values that move are
// in test/unit.mjs and c036-exports-wording.test.mjs). Its own file (c096). The full result holds 4 significant figures, so exact
// figures are read from the unslimmed risk (run.assets[i].risk) and the full result is then held to 1e-3 relative.
import { gzipSync, inflateRawSync } from "node:zlib";
import * as I from "../../src/impacts.js";
import { METHOD, screenPortfolio, buildResult, riskOf } from "../../src/screen.js";
import { toCsv, toXlsx } from "../../src/exports.js";
import { reportText } from "../../src/text.js";
import { Reader, GRIDS } from "../../src/grids.js";
import { fakeEnv } from "../env.mjs";
import { ok, eq, sample } from "./check.mjs";

const { env, rows, run, res } = await sample();
const full = res.full;
const near = (got, want, tol, msg) => ok(Math.abs(got - want) <= tol, `${msg}: got ${got}, want ${want}`);
const rel = (got, want) => Math.abs(got - want) <= 1e-3 * Math.abs(want);
const HZ = ["river_flood", "coastal_flood", "tropical_cyclone"];
const OFFICE = I.assetClass("Office");

// ---------------------------------------------------------------- 1 and 2. flood on the 1 km maps
{
  const depths = [0.3, 0.6, 0.9, 1.2, 1.8, 2.6];                  // D(200) = 1.8 + log10(2) x 0.8 = 2.040824 m
  const at = (protection, d = depths, more = {}) => I.floodImpact(d, { cls: OFFICE, region: "AS", protection, ...more });
  near(I.floodDamageRatio(2.040824, "com", "AS"), 0.460739, 1e-6, "c085: the damage ratio at 2.040824 m");
  for (const S of [0, 100, 150]) near(at(S).dr200, 0.460739, 1e-6, `c085: 1 km, standard ${S}: dr200`);
  eq([at(200).dr200, at(500).dr200], [0, 0], "c085: a standard of 200 years or more gives 0 at 1 in 200");
  near(at(0).dr100, 0.43284, 1e-9, "c085: dr100 with no standard");
  eq([at(100).dr100, at(150).dr100], [0, 0], "c085: dr100 is 0 where the standard is 100 years or more");
  const falls = at(0, [0.3, 0.6, 0.9, 1.2, 1.8, 1.5]);
  near(falls.dr200, 0.43284, 1e-9, "c085: where the map falls from 100 to 1000 years, 200 years reads the 100-year depth");
  ok(falls.dr200 === falls.dr100, "c085: ...so dr200 equals dr100");
  eq(at(0, [0, 0, 0, 0, 0, 0]).dr200, 0, "c085: a dry map gives 0");

  const rest = ({ dr200, ...x }) => x;
  for (const S of [0, 100]) eq(rest(at(S, depths, { d200: 3.5 })), rest(at(S)), `c085: standard ${S}: a 200-year depth passed in changes no ead, downtime, d100 or dr100`);
  near(at(0, depths, { d200: 3.5 }).dr200, I.floodDamageRatio(3.5, "com", "AS"), 1e-12, "c085: the depth passed in is the one read");
  near(at(0, depths, { d200: 1.0 }).dr200, 0.43284, 1e-9, "c085: a depth passed in below the 100-year one is held at it");
}

// ---------------------------------------------------------------- 3. Jakarta's coast, from the sample run
{
  const u = run.assets.find((a) => a.ref === "P12"), f = full.assets.find((a) => a.ref === "P12");
  // c283: the depth is the mean of the four wet squares among the nine, 0.9 m at 1 in 100 and 1.0 m at 1 in 1,000
  near(u.risk.per.today.by.coastal_flood.dr200_pct / 100, 0.27251, 0.00001, "c085: Jakarta, coast, today, 1 in 200");
  eq(u.risk.per.today.by.coastal_flood.dr100_pct, 0, "c085: Jakarta, coast, today, 1 in 100 (standard 100 years)");
  ok(rel(f.risk.per.today.by.coastal_flood.dr200_pct, 27.251) && rel(f.risk.per.today.tail_200_pct, 27.251),
    `c085: the full result carries dr200_pct and tail_200_pct (${f.risk.per.today.by.coastal_flood.dr200_pct}, ${f.risk.per.today.tail_200_pct})`);
  ok(!("dr200" in f.scores.coastal_flood.today.impact), "c085: the full result's scores drop dr200, as they drop dr100");
}

// ---------------------------------------------------------------- 4. the 90 m map's 200-year depth
{
  const J = [0.2, 0.4, 0.7, 0.8, 0.9, 1.1, 1.4], Ah = [0.3, 0.6, 0.9, 1.2, 1.8, 2.6], As = [0.4, 0.8, 1.1, 1.4, 2.0, 2.6];
  near(I.jrcRiverDepths(J, Ah, Ah).d200, 1.1, 1e-12, "c085: today the 200-year depth is the mapped one");
  near(I.jrcRiverDepths(J, [0, 0, 0, 0, 0, 0], As).d200, 1.1, 1e-12, "c085: with no 1 km change to carry it is the mapped one too");
  const t = As[4] + Math.log10(2) * (As[5] - As[4]);
  near(t, 2.180618, 1e-6, "c085: Aqueduct's 200-year depth in the view");
  near(I.shiftedRp(200, t, Ah), 299.0698, 1e-4, "c085: the return period it is read at");
  near(I.jrcRiverDepths(J, Ah, As).d200, 1.231735, 1e-6, "c085: the view's 200-year depth");
}

// ---------------------------------------------------------------- 5. the 90 m map through the whole screening
{
  const DH = [23.7639, 90.4011];                                   // Dhaka P07; stand-ins built as test/unit.mjs builds them
  const JG = GRIDS["flood-jrc"], JP = JG.tile * JG.tile, jc = Reader.jrcCell(...DH);
  const bytes = new Uint8Array(JP * JG.layers);
  [2, 4, 7, 8, 9, 11, 14, 0].forEach((b, i) => { bytes[i * JP + (jc.r % JG.tile) * JG.tile + (jc.c % JG.tile)] = b; });
  const tiles = new Map([[`${JG.prefix}331-1352.bin`, gzipSync(bytes)]]);
  const store = { async get(key) { const b = tiles.get(key); return b ? { arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) } : null; } };
  const fc = Reader.cell(GRIDS.flood, ...DH), fty = Math.floor(fc.r / 240), ftx = Math.floor(fc.c / 240), fk = (fc.r - fty * 240) * 240 + (fc.c - ftx * 240);
  const aq = new Uint8Array(GRIDS.flood.layers.length * 6 * 240 * 240);
  GRIDS.flood.layers.forEach((name, li) => [3, 6, 9, 12, 18, 26].forEach((b, ri) => { aq[(li * 6 + ri) * 240 * 240 + fk] = name === "85_2050" ? [4, 8, 11, 14, 20, 26][ri] : b; }));
  const swap = (e) => ({ ...e, ASSETS: { fetch: (req) => (new URL(req.url).pathname === `/grids/flood/r/${fty}-${ftx}.bin` ? Promise.resolve(new Response(gzipSync(aq))) : e.ASSETS.fetch(req)) } });
  const screen = async (e) => {
    const r = await screenPortfolio([{ name: "Dhaka office", latitude: DH[0], longitude: DH[1], type: "Office" }], swap(e), {});
    return { a: r.assets[0], full: buildResult(r, "2026-12-24").full.assets[0] };
  };
  const mapped = await screen({ ...fakeEnv(), FLOOD_JRC: store }), plain = await screen(fakeEnv());
  eq([mapped.a.ctx.protRiv, mapped.a.ctx.riverMap, plain.a.ctx.riverMap], [50, "jrc90", "aqueduct1km"], "c085: Dhaka's river standard is 50 years, and the two runs read the 90 m and the 1 km map");
  // view, 1 in 200 wanted, 1 in 100 wanted. A lost wiring would give 33.013478, 34.699198 and 33.013478 at 1 in 200.
  for (const [view, want200, want100] of [["today", 33.732, 30.348], ["ssp585_2050", 35.644797, 33.239720], ["ssp245_2050", 33.732, 30.348]]) {
    const k = mapped.a.risk.per[view].by.river_flood, f = mapped.full.risk.per[view].by.river_flood;
    near(k.dr200_pct, want200, 1e-6, `c085: 90 m, ${view}: dr200_pct`);
    near(k.dr100_pct, want100, 1e-6, `c085: 90 m, ${view}: dr100_pct`);
    ok(rel(f.dr200_pct, want200) && rel(mapped.full.risk.per[view].tail_200_pct, want200), `c085: 90 m, ${view}: the full result carries dr200_pct and tail_200_pct (${f.dr200_pct}, ${mapped.full.risk.per[view].tail_200_pct})`);
  }
  near(plain.a.risk.per.today.by.river_flood.dr200_pct, 46.0739, 1e-4, "c085: without the 90 m tiles the 1 km map is read");
}

// ---------------------------------------------------------------- 6. cyclone
{
  const wind = (w) => I.windImpact(w, { cls: OFFICE, vHalf: 70.8 });
  const a = wind([20, 25, 35, 40, 45, 50, 55]), gap = wind([20, 25, 35, 40, null, 50, 55]);
  near(a.dr100, 0.077522, 1e-6, "c085: cyclone, 40 m/s at 100 years");
  near(a.dr200, 0.152115, 1e-6, "c085: cyclone, 45 m/s at 200 years");
  near(gap.dr200, 0.077522, 1e-6, "c085: cyclone, no wind at 200 years: the 100-year figure stands");
  ok(gap.dr200 === gap.dr100, "c085: ...exactly");
  eq([wind(null).dr200, wind([0, 0, 0, 0, 0, 0, 0]).dr200], [0, 0], "c085: no winds, 0");
}

// ---------------------------------------------------------------- 7. the worst hazard, not a sum
{
  const im = (dr200) => ({ today: { impact: { ead: 0.001, downtime_days: 0, days_affected: 0, ...(dr200 != null && { dr100: 0, dr200 }) } } });
  const k = riskOf({ value: 1e6, revenue: null, ctx: { cls: OFFICE }, scores: { river_flood: im(0.4), coastal_flood: im(0.1), tropical_cyclone: im(0.3), wildfire: im() } }).per;
  near(k.today.tail_200_pct, 40, 1e-9, "c085: 0.4, 0.1 and 0.3 give 40, not the sum");
  eq([k.ssp585_2050.tail_200_pct, "dr200_pct" in k.today.by.wildfire], [0, false], "c085: no event damage, 0; wildfire has no dr200_pct");
}

// ---------------------------------------------------------------- 8. the samples
{
  const bad = [];
  for (const [label, assets] of [["unslimmed", run.located], ["full", full.assets.filter((a) => a.risk)]]) for (const a of assets) for (const [view, k] of Object.entries(a.risk.per)) {
    const of = HZ.filter((z) => k.by[z]).map((z) => k.by[z]);
    if (of.some((b) => !(b.dr200_pct >= b.dr100_pct))) bad.push(`${label} ${a.ref} ${view}: below`);
    if (k.tail_200_pct !== Math.max(0, ...of.map((b) => b.dr200_pct))) bad.push(`${label} ${a.ref} ${view}: tail ${k.tail_200_pct}`);
  }
  eq(bad, [], "c085: in every view dr200_pct is at least dr100_pct for each hazard, and tail_200_pct is the largest");
}

// ---------------------------------------------------------------- helpers: the files read back
const H100 = "Damage % in a 1-in-100 event after flood protection (worst of flood and cyclone)";
const H200 = "Damage % in a 1-in-200 event after flood protection, to two significant figures (worst of flood and cyclone; one event at this asset; 0 can mean a dry flood map, or defences to 1 in 200 years or more)";
const I100 = "Damage % in a 1-in-100 event after flood protection";
const I200 = "Damage % in a 1-in-200 event at this asset, after flood protection, to two significant figures";
const V100 = "1-in-100 event damage % today (after flood protection)";
const V200 = "1-in-200 event damage % today, to two significant figures (one event at this asset, after flood protection; 0 can mean a dry flood map, or defences to 1 in 200 years or more)";
const T100 = "1-in-100 event damage today (after flood protection)";
const T200 = "1-in-200 event damage today, % of value to two significant figures (one event at this asset, after flood protection)";
const ZEROS = "A 0 in the event damage columns can mean that the flood map is dry at the asset, or that the flood protection standard is that return period or higher. It does not mean the asset cannot flood.";

const parseCsv = (s) => {
  const out = [];
  let row = [], cell = "", quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) { if (c !== '"') cell += c; else if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell.replace(/\r$/, "")); out.push(row); row = []; cell = ""; }
    else cell += c;
  }
  return out;
};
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
// A sheet's rows, each cell by column letter with its value (v) and style (s).
const sheetRows = (xml) => [...xml.matchAll(/<row r="\d+"[^>]*>([\s\S]*?)<\/row>/g)].map((m) => Object.fromEntries(
  [...m[1].matchAll(/<c r="([A-Z]+)\d+"(?: s="(\d+)")?[^>]*?(?:\/>|>([\s\S]*?)<\/c>)/g)].map((c) => {
    const v = (c[3] || "").match(/<v>([^<]*)<\/v>/), t = (c[3] || "").match(/<t[^>]*>([\s\S]*?)<\/t>/);
    return [c[1], { v: v ? Number(v[1]) : t ? plainText(t[1]) : null, s: Number(c[2] || 0) }];
  })));
const heads = (sheet) => Object.values(sheet[0]).map((x) => x.v);
const colOf = (sheet, head) => Object.entries(sheet[0]).find(([, x]) => x.v === head)?.[0];
const num = (s) => (s === "" || s == null ? null : Number(s));
// Everything the three outputs print of the two event damages, one entry for each row: { key, p100, p200 } as printed.
const readBack = async (result) => {
  const csv = parseCsv(toCsv(result, "https://example").slice(1));
  const c100 = csv[0].indexOf(H100), c200 = csv[0].indexOf(H200);
  const files = unz(await toXlsx(result, "https://example"));
  const imp = sheetRows(files["xl/worksheets/sheet3.xml"]), vr = sheetRows(files["xl/worksheets/sheet4.xml"]);
  const i100 = colOf(imp, I100), i200 = colOf(imp, I200), v100 = colOf(vr, V100), v200 = colOf(vr, V200);
  const md = reportText(result).split("\n");
  const at = md.findIndex((l) => l.startsWith("| # | Asset |"));
  const cells = (l) => l.split("|").slice(1, -1).map((x) => x.trim());
  const head = at < 0 ? [] : cells(md[at]), tableRows = [];
  for (let k = at + 2; at >= 0 && md[k]?.startsWith("| "); k++) tableRows.push(cells(md[k]));
  const pctIn = (s) => (s === "n/a" ? null : Number(s.match(/(-?[\d.]+)%/)[1]));
  return {
    csvHead: csv[0], impHead: heads(imp), varHead: heads(vr), textHead: head, md: md.join("\n"),
    csv: csv.slice(1).filter((r) => /^P\d\d$/.test(r[0])).map((r) => ({ ref: r[0], view: r[csv[0].indexOf("View")], p100: num(r[c100]), p200: num(r[c200]) })),
    impacts: imp.slice(1).map((r) => ({ asset: r.A.v, view: r.B.v, hazard: r.C.v, p100: r[i100]?.v ?? null, p200: r[i200]?.v ?? null, s100: r[i100]?.s ?? 0, s200: r[i200]?.s ?? 0 })),
    var: vr.slice(1).map((r) => ({ ref: r.A.v, p100: r[v100]?.v ?? null, p200: r[v200]?.v ?? null, s200: r[v200]?.s ?? 0 })),
    text: tableRows.map((r) => ({ name: r[1], p100: pctIn(r[head.indexOf(T100)]), p200: pctIn(r[head.indexOf(T200)]), t100: r[head.indexOf(T100)], t200: r[head.indexOf(T200)] })),
  };
};
const below = (back, label) => ["csv", "impacts", "var", "text"].flatMap((f) => back[f]
  .filter((r) => (r.p100 == null) !== (r.p200 == null) || (r.p100 != null && !(r.p200 >= r.p100)))
  .map((r) => `${label} ${f} ${r.ref ?? r.asset ?? r.name} ${r.view ?? ""}: ${r.p100} then ${r.p200}`));
const plain = await readBack(full);

// ---------------------------------------------------------------- 9. the print rule
{
  const bad = below(plain, "sample");
  // depth at 100 and at 1000 years (industry curve, Asia, no standard); exact 1 in 100 and 200; CSV; both Excel sheets; text
  for (const [d100, d1000, exact, csv, xl, text] of [
    [2.0, 2.1, [43.020, 43.273], [43.02, 43.02], [43.02, 43.02], ["43.0%", "43%"]],
    [1.3, 1.3, [34.212, 34.212], [34.212, 34.212], [34.212, 34.212], ["34.2%", "34.2%"]],
    [1.3, 1.4, [34.212, 34.743], [34.212, 35], [34.212, 35], ["34.2%", "35%"]],
  ]) {
    const label = `c085: ${d100} m and ${d1000} m`;
    const imp = I.floodImpact([0, 0, 0, 0, d100, d1000], { cls: I.assetClass("Warehouse"), region: "AS" });
    near(100 * imp.dr100, exact[0], 5e-4, `${label}: 1 in 100`);
    near(100 * imp.dr200, exact[1], 5e-4, `${label}: 1 in 200`);
    const made = structuredClone(full), a = made.assets.find((x) => x.ref === "P12"), k = a.risk.per.today;
    Object.assign(k.by.coastal_flood, { dr100_pct: 100 * imp.dr100, dr200_pct: 100 * imp.dr200 });
    Object.assign(k, { tail_100_pct: 100 * imp.dr100, tail_200_pct: 100 * imp.dr200, tail_100_loss: a.value * imp.dr100 });
    const back = await readBack(made);
    const c = back.csv.find((r) => r.ref === "P12" && r.view === "Today"), v = back.var.find((r) => r.ref === "P12");
    const m = back.impacts.find((r) => r.asset === a.name && r.view === "Today" && r.hazard === "Coastal flooding"), t = back.text.find((r) => r.name === a.name);
    eq([c.p100, c.p200], csv, `${label}: CSV`);
    eq([m.p100, m.p200], xl, `${label}: Excel Impacts`);
    eq([v.p100, v.p200], xl, `${label}: Excel Value at risk`);
    eq([`${t.p100.toFixed(1)}%`, t.t200], text, `${label}: text report`);
    // where the 1-in-100's value stands, the new cell has its 0.000 style; otherwise the default
    eq([m.s200, v.s200], xl[0] === xl[1] ? [12, 12] : [0, 0], `${label}: Excel cell styles`);
    bad.push(...below(back, label));
  }
  eq(bad, [], "c085: in no row of any output is the 1-in-200 below the 1-in-100 printed beside it");
}

// ---------------------------------------------------------------- 10. headers, and every new cell
{
  eq(plain.csvHead.slice(-3), ["Undiscounted losses to 2100", H200, "Notes"], "c085: the CSV column is last before Notes");
  eq(plain.impHead.slice(-3), ["Longest dry spell (days)", I200, "Notes"], "c085: the Impacts column is last before Notes");
  eq(plain.varHead.at(-1), V200, "c085: the Value at risk column is at the far right");
  eq(plain.textHead.slice(-2), [T100, T200], "c085: the text report's column is directly after the 1-in-100");
  const all = [plain.csvHead, plain.impHead, plain.varHead, plain.textHead].flat();
  eq(all.filter((h) => h.includes("1-in-200") && /loss/i.test(h)), [], "c085: no column header holds both 1-in-200 and loss");

  const rd = (v, n) => Math.round(v * 10 ** n) / 10 ** n;
  const rule = (v200, p100) => { const s = rd(Number(v200.toPrecision(2)), 3); return s < p100 ? [p100, true] : [s, false]; };
  const bad = [];
  let seen = 0;
  for (const a of full.assets.filter((x) => x.risk)) {
    for (const [view, k] of Object.entries(a.risk.per)) {
      const got = plain.csv.filter((r) => r.ref === a.ref)[Object.keys(a.risk.per).indexOf(view)];
      seen++;
      if (got.p200 !== rule(k.tail_200_pct, rd(k.tail_100_pct, 3))[0]) bad.push(`csv ${a.ref} ${view}: ${got.p200}`);
    }
    for (const h of full.horizons) for (const z of full.hazards) {
      const got = plain.impacts.find((r) => r.asset === a.name && r.view === h.label && r.hazard === z.label);
      if (!got) continue;
      const b = a.risk.per[h.id].by[z.id];
      const want = b?.dr200_pct == null ? [null, false] : rule(b.dr200_pct, rd(b.dr100_pct, 4));
      seen++;
      if (got.p200 !== want[0] || got.s200 !== (want[1] ? 12 : 0)) bad.push(`impacts ${a.ref} ${h.id} ${z.id}: ${got.p200} style ${got.s200}, want ${want}`);
    }
    const k = a.risk.per.today, v = plain.var.find((r) => r.ref === a.ref), want = rule(k.tail_200_pct, rd(k.tail_100_pct, 4));
    seen++;
    if (v.p200 !== want[0] || v.s200 !== (want[1] ? 12 : 0)) bad.push(`var ${a.ref}: ${v.p200} style ${v.s200}, want ${want}`);
  }
  eq([bad.length, bad.slice(0, 4), seen > 12 * 19], [0, [], true], "c085: every new cell of the sample follows the print rule");
}

// ---------------------------------------------------------------- 11. the text report
{
  ok(plain.md.includes(T200) && plain.md.split(ZEROS).length === 2, "c085: with values, the text report has the column and the sentence on zeros once");
  ok(plain.md.includes(`\n\n${ZEROS}`), "c085: the sentence stands under the table, not in it");
  const none = reportText(buildResult(await screenPortfolio(rows.map((r) => ({ ...r, value: "" })), env, {}), "2026-12-03").full);
  ok(!none.includes("1-in-200") && !none.includes("A 0 in the event damage columns"), "c085: with no values, neither the column nor the sentence");
}

// ---------------------------------------------------------------- 12. the words
{
  const said = [
    "The 1-in-200 event damage is the same figure at 1 in 200 years, given in the files to two significant figures and never below the 1-in-100 figure beside it.",
    "The 1 km flood maps have no 200-year map, so there the depth is read between the 100 and 1000-year maps and is less certain.",
    "A flood damage of 0 in either figure can mean that the map is dry at the asset, or that the protection standard is that return period or higher; it does not mean the asset cannot flood.",
    "A flood event rarer than the protection standard is counted as if the defences were not there, and the standard is one figure for a region.",
    "Each is one event at one asset, not a forecast, and not a portfolio's 1-in-100 or 1-in-200 loss.",
  ];
  ok(METHOD.var.includes(`it is not added across hazards or assets. ${said.join(" ")} Portfolio figures are simple sums`),
    "c085: METHOD.var says what the 1-in-200 figure is, straight after the 1-in-100 sentence");
  ok(!METHOD.var.includes(String.fromCharCode(0x2014)), "c085: no em dash");
}
