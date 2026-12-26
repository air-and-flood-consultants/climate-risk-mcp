// c178: the text report, the short summary and the portfolio PDF carry one line for the whole list where a hazard scores lower under
// a higher scenario (c041's note), and print no empty view line where nothing is located (c174). Spec: Climate/specs/c178 (Test plan
// 1 to 4 and 7; 5 is c162-text-summary.test.mjs; 6 is in the build notes), with the guard its spec review asks for on the PDF. Its own
// file (c096), with no stored pin of a whole output (c115).
import { PDFDocument, PDFArray, decodePDFRawStream } from "pdf-lib";
import { orderLine, screenPortfolio, buildResult } from "../../src/screen.js";
import { reportText } from "../../src/text.js";
import { buildPdf } from "../../src/report.js";
import { jumpLine } from "../../src/river.js";
import { centreNote } from "../../src/geocode.js";
import { DOWNTIME_NOTE } from "../../src/charts.js";
import { unreadNote } from "../../src/sums.js";
import { HORIZONS, KEY_HORIZONS, REPORT, LINKS } from "../../src/config.js";
import * as check from "./check.mjs";

// The test runner shows only the end of the output, so this file's failures are printed again at exit.
const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); check.ok(c, m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)?.slice(0, 600)}, want ${JSON.stringify(b)?.slice(0, 600)}`);
process.on("exit", () => { if (fails.length) console.log(`c178 FAILURES (${fails.length}):\n${fails.slice(0, 8).join("\n")}`); });

const { env, rows, run: SAMPLE, res, A } = await check.sample();
const screen = (list) => screenPortfolio(list, env, {});
const times = (hay, needle) => hay.split(needle).length - 1;
const WORDS = ": scored lower than under ";
const FIRST = (n, m, names) => `Scenario order: at ${n} of ${m} located asset${m === 1 ? "" : "s"}, a hazard is scored lower than under the next lower scenario for the same year in at least one view: ${names}.`;
const MIDDLE = (names) => `The overall score is lower too, in at least one view, at: ${names}.`;
const LAST = "Scores follow the data and are not put in order. The Notes columns of the Excel and CSV downloads give each hazard and view.";
const SAMPLE_LINE = `${FIRST(9, 12, "Canary Wharf office; Rotterdam port warehouse; Miami data centre; Phoenix logistics hub; Mumbai office; and 4 more")} ` +
  `${MIDDLE("Mumbai office; Dhaka garment factory")} ${LAST}`;

// ---------------------------------------------------------------- 1. the line
{
  const line = orderLine(res.full.assets);
  eq([line, line.length], [SAMPLE_LINE, 479], "c178 1: the sample's line, worked example 1");

  // by a second route: the scores, not the notes
  const UNDER = { ssp245: "ssp126", ssp585: "ssp245", rcp45: "rcp26", rcp85: "rcp45" };
  const pairs = HORIZONS.map((h) => h.id).map((id) => [id, id.split("_")]).filter(([, [s]]) => UNDER[s]).map(([id, [s, y]]) => [id, `${UNDER[s]}_${y}`]);
  const lower = res.full.assets.filter((a) => a.overall && pairs.some(([v, u]) => Object.values(a.scores).some((z) => z[v]?.score < z[u]?.score)));
  const too = res.full.assets.filter((a) => a.overall && pairs.some(([v, u]) => a.overall[v].score < a.overall[u].score));
  eq([lower.map((a) => a.ref), too.map((a) => a.ref)], [["P01", "P02", "P03", "P05", "P06", "P07", "P09", "P10", "P11"], ["P06", "P07"]], "c178 1: the scores give the same 9 and 2 assets");

  const P09 = buildResult(await screen(rows.filter((r) => r.ref === "P09")), "2026-12-26");
  eq(orderLine(P09.full.assets), `${FIRST(1, 1, "Lagos office")} ${LAST}`, "c178 1: Lagos alone, worked example 2: \"located asset\" and no middle sentence");

  const PLAIN = "Drying and drought: scored lower than under SSP2-4.5 for the same year (Low there)";
  const TOO = `${PLAIN}, and the overall score is lower too`;
  const made = (name, notes) => ({ name, overall: {}, scores: { drought: { ssp585_2050: { score: 1, ...(notes && { notes }) } } } });
  const nowhere = { name: "Nowhere", scores: null, overall: null };
  eq([orderLine([]), orderLine([made("a"), made("b", ["another note"]), nowhere]), orderLine([nowhere])], ["", "", ""], "c178 1: no order note, no line");
  eq(orderLine([nowhere, made("a", [PLAIN]), made("b")]), `${FIRST(1, 2, "a")} ${LAST}`, "c178 1: an asset not located is left out of both counts");
  const five = ["a", "b", "c", "d", "e"];
  eq(orderLine(five.map((n) => made(n, [PLAIN]))), `${FIRST(5, 5, "a; b; c; d; e")} ${LAST}`, "c178 1: five names are all printed");
  eq(orderLine([...five, "f"].map((n) => made(n, [TOO]))), `${FIRST(6, 6, "a; b; c; d; e; and 1 more")} ${MIDDLE("a; b; c; d; e; and 1 more")} ${LAST}`, "c178 1: of six, five are named");
  eq(orderLine([made("x".repeat(61), [PLAIN, TOO])]), `${FIRST(1, 1, `${"x".repeat(57)}...`)} ${MIDDLE(`${"x".repeat(57)}...`)} ${LAST}`, "c178 1: a name of 61 characters is cut to 57 and three dots");
  const longest = orderLine(Array.from({ length: 250 }, () => made("N".repeat(60), [TOO])));
  const names = `${Array(5).fill("N".repeat(60)).join("; ")}; and 245 more`;
  eq([longest, longest.length], [`${FIRST(250, 250, names)} ${MIDDLE(names)} ${LAST}`, 976], "c178 1: the longest line, 250 assets: 976 characters");
}

// ---------------------------------------------------------------- 2. its place in the two texts
// A copy of a run with the order notes taken out. The sample run is shared, so nothing in it is changed.
const stripped = (run) => ({ ...run, assets: run.assets.map((a) => (!a.scores ? a : { ...a, scores: Object.fromEntries(Object.entries(a.scores).map(([z, byH]) =>
  [z, Object.fromEntries(Object.entries(byH).map(([h, s]) => [h, s?.notes ? { ...s, notes: s.notes.filter((n) => !n.includes(WORDS)) } : s]))])) })) });
const texts = (run) => { const b = buildResult(run, "2026-12-26"); return { full: b.full, report: reportText(b.full), short: b.text }; };
{
  const o = texts(SAMPLE), bare = texts(stripped(SAMPLE));
  eq([times(o.report, SAMPLE_LINE), times(o.report, `\n\n${SAMPLE_LINE}\n\n`), o.short.split("\n").filter((l) => l === SAMPLE_LINE).length], [1, 1, 1],
    "c178 2: once in the text report, a paragraph of its own, and once in the short summary, on one line");
  eq([o.report.includes(WORDS), o.short.includes(WORDS)], [false, false], "c178 2: neither text prints the note itself");
  eq([bare.report, bare.short], [o.report.replace(`\n\n${SAMPLE_LINE}`, ""), o.short.replace(`\n${SAMPLE_LINE}`, "")], "c178 2: without the order notes both texts are the same less the line");
  eq([orderLine(bare.full.assets), bare.report.includes("Scenario order:"), bare.short.includes("Scenario order:")], ["", false, false], "c178 2: and hold no line");

  // with c220's line and a place name note: this line, then c220's, then the place name note
  const marked = { ...SAMPLE, assets: SAMPLE.assets.map((a) => (a.ref === "P02" ? { ...a, ctx: { ...a.ctx, riverReason: "depth_jump" } }
    : a.ref === "P05" ? { ...a, location: { ...a.location, precision: "city centre", found_as: "Somewhere" } } : a)) };
  const m = texts(marked), line = orderLine(m.full.assets), jump = jumpLine(m.full.assets), centre = centreNote(m.full.assets);
  ok(line && jump && centre, "c178 2: the made case has all three");
  ok(m.report.includes(`\n\n${line}\n\n${jump}\n\n${centre}\n`), "c178 2: in the text report, the order of the three");
  ok(m.short.includes(`\n${line}\n${jump}\n${centre}\n`), "c178 2: in the short summary, the order of the three");
}

// ---------------------------------------------------------------- 3. the portfolio PDF
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x02, 0x58, 0x04, 0xb0, 0x01, 0x01, 0x11, 0x00, 0xff, 0xd9]);   // a header only (c127)
// Each page as the strings it draws, with where each starts.
const pagesOf = async (run, image = null) => {
  const full = buildResult(run, "2026-12-26").full;
  const doc = await PDFDocument.load(await buildPdf({ result: full, image, reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: LINKS.pdfFooter }));
  return doc.getPages().map((p) => {
    const c = p.node.Contents();
    const streams = c instanceof PDFArray ? c.asArray().map((r) => doc.context.lookup(r)) : [c];
    const body = streams.map((s) => Buffer.from(decodePDFRawStream(s).decode()).toString("latin1")).join("\n");
    return [...body.matchAll(/1 0 0 1 (-?[\d.]+) (-?[\d.]+) Tm\s*<([0-9A-Fa-f]+)>\s*Tj/g)].map((x) => ({ x: Number(x[1]), y: Number(x[2]), t: Buffer.from(x[3], "hex").toString("latin1") }));
  });
};
const title = (p) => p[1].t;
const joined = (p) => p.map((s) => s.t).join(" ");
const TABLE = "Assets and scores", MORE = `${TABLE} (continued)`;
for (const [label, image] of [["without a picture", null], ["with a picture", JPEG]]) {
  const now = await pagesOf(SAMPLE, image), bare = await pagesOf(stripped(SAMPLE), image);
  eq(now.map((p) => times(joined(p), SAMPLE_LINE)), now.map((p) => (title(p) === TABLE ? 1 : 0)), `c178 3 ${label}: the line is on the Assets and scores page, once, and on no other`);
  eq(now.filter((p) => title(p) === TABLE).length, 1, `c178 3 ${label}: there is one such page`);
  eq(now.filter((p) => title(p) !== TABLE).map(joined), bare.filter((p) => title(p) !== TABLE).map(joined), `c178 3 ${label}: every other page is as without the order notes, page 1 included`);
  ok(check.PORTFOLIO_PAGES.includes(now.length) && now.length === bare.length, `c178 3 ${label}: the page count keeps its limit and does not change (${bare.length} to ${now.length})`);
}
// Lists about as long as one table page holds, and the longest: every asset keeps a row, above the footer's space.
const base = SAMPLE.assets.find((a) => a.ref === "P06");
const list = (n) => ({ ...SAMPLE, assets: Array.from({ length: n }, (_, i) => ({ ...base, i: i + 1, ref: `R${i}`, name: `Site number ${i + 1} beside a river with a name of sixty characters`.padEnd(60, "x").slice(0, 60) })) });
for (const n of [24, 25, 26, 250]) {
  const now = await pagesOf(list(n)), bare = await pagesOf(stripped(list(n)));
  const table = now.filter((p) => title(p) === TABLE || title(p) === MORE);
  const numbers = table.flatMap((p) => p.filter((s) => s.x === 38 && /^\d+$/.test(s.t)));
  eq(numbers.map((s) => Number(s.t)), Array.from({ length: n }, (_, i) => i + 1), `c178 3: ${n} assets: every number is in the table, in order`);
  // a row's text stands 5 points above its stripe's foot
  ok(numbers.every((s) => s.y - 5 >= 52), `c178 3: ${n} assets: no row is drawn below y = 52 (${Math.min(...numbers.map((s) => s.y - 5))})`);
  ok(joined(table[0]).includes(orderLine(buildResult(list(n), "2026-12-26").full.assets)), `c178 3: ${n} assets: the line is on the first table page`);
  if (n === 25) eq([bare.filter((p) => title(p) === TABLE).length, bare.filter((p) => title(p) === MORE).length], [1, 0],
    "c178 3: 25 assets with no order note take one table page, as before: an empty line takes no room");
}

// ---------------------------------------------------------------- 4. nothing located (c174)
const SENTENCE = "No asset was located, so this report has no scores or figures; the reason for each is under Not located.";
const NONE = [{ name: "Nowhere" }, { name: "Mid ocean", latitude: 30, longitude: -40 }];
{
  const one = texts(await screen([{ name: "Nowhere" }]));
  const lines = one.short.split("\n");
  eq([lines.length, lines[0], lines[1], lines[2].startsWith("This is an indicative, desk-based screening")],
    [3, "Screened 1 asset for physical climate risk (0 located).", "Not located: Nowhere (No address or coordinates).", true], "c178 4: the short summary of worked example 4");

  for (const [label, asked] of [["plain", NONE], ["with values", NONE.map((r) => ({ ...r, value: "900000000", revenue: "5000000" }))], ["with an unread value", [{ ...NONE[0], value: "1.2m" }, NONE[1]]]]) {
    const o = texts(await screen(asked));
    eq(o.short.split("\n").filter((l) => l.endsWith(": .")), [], `c178 4 ${label}: the short summary has no empty view line`);
    ok(o.short.includes("(0 located)") && o.short.includes("Not located: Nowhere (No address or coordinates); Mid ocean (Check the coordinates"), `c178 4 ${label}: and keeps the count and each reason`);
    eq([times(o.report, SENTENCE), ...["Portfolio by scenario and horizon", "| View |", DOWNTIME_NOTE, "portfolio table above", "Present value"].map((s) => o.report.includes(s))],
      [1, false, false, false, false, false], `c178 4 ${label}: the report has the sentence once, and no portfolio heading, table, downtime note or pointer to them`);
    ok(["\n## Not located\n- Nowhere: No address or coordinates\n- Mid ocean: Check the coordinates", "\n## Method and limits\n", "Future views are ensemble medians. Method, code and data licences: "].every((s) => o.report.includes(s)),
      `c178 4 ${label}: the reasons, the method section and the licences line stay`);
    if (o.full.unread) ok(o.report.includes(`\n${unreadNote(o.full.unread)}\n`) && o.short.includes(`\n${unreadNote(o.full.unread)}\n`), `c178 4 ${label}: both texts keep the line on the unread value`);
    eq([!!o.full.unread, o.report.includes("—"), o.short.includes("—")], [label === "with an unread value", false, false], `c178 4 ${label}: the unread case is the one meant, and no em dash`);
  }

  const mixed = texts(await screen([rows[0], NONE[0]]));
  const view = (id) => mixed.full.horizons.find((h) => h.id === id).label;
  eq(KEY_HORIZONS.map((k) => mixed.short.split("\n").filter((l) => l.startsWith(`${view(k)}: `) && !l.endsWith(": .")).length), KEY_HORIZONS.map(() => 1), "c178 4: one located and one not: the four view lines");
  eq(["\n## Portfolio by scenario and horizon\n", "\n| View |", `\n${DOWNTIME_NOTE}\n`, "Other views (2030 and the SSP1-2.6, RCP2.6, RCP4.5 and RCP8.5 scenarios) are in the portfolio table above and in the files. Method, code and data licences: ", SENTENCE]
    .map((s) => times(mixed.report, s)), [1, 1, 1, 1, 0], "c178 4: and the heading, table, downtime note and pointer, without the new sentence");
}

// ---------------------------------------------------------------- 7. no em dash in the new line
ok(!SAMPLE_LINE.includes("—") && !orderLine(res.full.assets).includes("—"), "c178 7: no em dash in the line");
