// c162: the text report and the short summary say what the damage figures are and when a view uses borrowed data. Spec:
// Climate/specs/c162 (Test plan 1 to 6 and 8; 7, the portfolio PDF unmoved, is c036-exports-wording.test.mjs), with the two
// wordings of its spec review, round 1. Its own file (c096), with no stored pin of a whole output (c115).
import { BASIS_NOTE, SCORE_NOTE } from "../../src/exports.js";
import { reportText } from "../../src/text.js";
import { screenPortfolio, buildResult } from "../../src/screen.js";
import { HORIZONS } from "../../src/config.js";
import { BELOW_TODAY_NOTE } from "../../src/river.js";
import * as check from "./check.mjs";

// The test runner shows only the end of the output, so this file's failures are printed again at exit.
const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); check.ok(c, m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)?.slice(0, 600)}, want ${JSON.stringify(b)?.slice(0, 600)}`);
process.on("exit", () => { if (fails.length) console.log(`c162 FAILURES (${fails.length}):\n${fails.slice(0, 8).join("\n")}`); });

const { env, rows, res, A } = await check.sample();
const full = res.full;
const md = reportText(full);
const screen = async (list) => buildResult(await screenPortfolio(list, env, {}), "2026-12-03");

const STAR = "Views marked * use data borrowed from another scenario or year, here and in the rest of this report: see Flags.";
const PART = "11 of 12 located assets have a value: in the table below, value at High or above, expected annual damage and damage % of value cover those only. " +
  "All other money figures here, such as annual loss and present values, leave out damage to the rest.";
const UNVALUED = "No located asset has a value: the money figures here, such as annual loss and present values, are disruption only and include no damage.";
const CLOSING = "Each count is the assets with that flag in at least one of the views named, and \"here\" means at those assets. The Notes columns of the Excel and CSV downloads say which assets, for every view.";
// c018's eleven texts and the 90 m map note.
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

const times = (hay, needle) => hay.split(needle).length - 1;
// The portfolio section: the lines between the heading and the table, and the table's cells row by row.
const portfolio = (text) => {
  const lines = text.split("\n## Portfolio by scenario and horizon\n")[1].split("\n");
  const start = lines.findIndex((l) => l.startsWith("| "));
  const end = lines.findIndex((l, i) => i > start && !l.startsWith("| "));
  return { above: lines.slice(0, start), rows: lines.slice(start, end).map((l) => l.slice(2, -2).split(" | ")) };
};
// The Flags section's lines, or null.
const flagsOf = (text) => text.split("\n## Flags\n")[1]?.split("\n\n## ")[0].split("\n") ?? null;
const firstColumn = (text) => portfolio(text).rows.slice(2).map((r) => r[0]);
const labelled = (ids) => HORIZONS.map((h) => (ids.includes(h.id) ? `${h.label} *` : h.label));
const futures = HORIZONS.filter((h) => h.family).map((h) => h.id);

// ---------------------------------------------------------------- 1. the texts
{
  eq([times(md, BASIS_NOTE), times(md, SCORE_NOTE), md.includes("Damage and disruption come from published curves for the asset type.")], [1, 1, false],
    "c162: the report has the basis sentence and the score sentence once each, and the replaced sentence is gone");
  ok(md.includes(`leaving out temperature rise and sea level rise (shown as indicators). ${BASIS_NOTE}\n`), "c162: the sentence on the score scale stays, with the basis sentence after it");
  ok(md.includes(`\n## Assets: overall score and impacts\nImpacts are a year, today and in 2050, SSP5-8.5.\n${SCORE_NOTE}\n\n| # | Asset |`), "c162: the score sentence is above the assets table, with an empty line between them");
}

// ---------------------------------------------------------------- 2. the stars
// Every borrowed note of every located asset in all 19 views, by a loop of the test's own.
const borrowed = (n) => !n.startsWith("River flood: the 1 km Aqueduct map is used here") && n !== BELOW_TODAY_NOTE && !n.includes(": scored lower than under ");
const found = new Map();
for (const h of HORIZONS) for (const a of full.assets) {
  if (!a.location) continue;
  for (const z of full.hazards) for (const n of a.scores[z.id]?.[h.id]?.notes ?? []) {
    if (!borrowed(n)) continue;
    if (!found.has(n)) found.set(n, { views: new Set(), refs: new Set() });
    found.get(n).views.add(h.id);
    found.get(n).refs.add(a.ref);
  }
}
{
  const starred = HORIZONS.map((h) => h.id).filter((v) => [...found.values()].some((f) => f.views.has(v)));
  eq(starred, futures, "c162: for the sample the 18 future views are borrowed and Today is not");
  const p = portfolio(md);
  eq(firstColumn(md), labelled(starred), "c162: the portfolio table stars the views the notes say");
  eq(p.above, [STAR, ""], "c162: the star line stands above the table with an empty line between them");
  eq([p.rows.length, [...new Set(p.rows.map((r) => r.length))]], [21, [p.rows[0].length]], "c162: every row has as many cells as the header");
}

// ---------------------------------------------------------------- 3. the Flags section
{
  const SIX = "(12 of 12 assets): RCP2.6, RCP4.5, RCP8.5 (2030, 2050, 2100)";
  eq(flagsOf(md), [
    CLOSING,
    `- ${BORROWED[0]} (12 of 12 assets): SSP1-2.6, RCP2.6 (2030, 2050, 2100)`,
    `- ${BORROWED[10]} (9 of 12 assets): SSP1-2.6, SSP2-4.5, SSP5-8.5 (2030, 2050, 2100)`,
    `- ${BORROWED[2]} (12 of 12 assets): SSP1-2.6, SSP2-4.5, SSP5-8.5, RCP2.6, RCP4.5, RCP8.5 (2100)`,
    `- ${BORROWED[1]} (12 of 12 assets): SSP2-4.5, SSP5-8.5 (2030, 2050, 2100)`,
    `- ${BORROWED[4]} ${SIX}`,
    `- ${BORROWED[8]} ${SIX}`,
    `- ${BORROWED[9]} ${SIX}`,
    `- ${BORROWED[3]} ${SIX}`,
    `- ${BORROWED[7]} (9 of 12 assets): RCP2.6, RCP4.5, RCP8.5 (2030, 2050, 2100)`,
  ], "c162: the sample's Flags section is the spec's, line for line");

  // by a second route: each line's groups expanded back to views are the test's own set
  const expanded = flagsOf(md).slice(1).map((line) => {
    const [, note, n, m, views] = line.match(/^- (.*) \((\d+) of (\d+) assets?\): (.*)$/);
    const labels = views.split("; ").flatMap((g) => {
      const [, scenarios, years] = g.match(/^(.*) \((.*)\)$/);
      return scenarios.split(", ").flatMap((s) => years.split(", ").map((y) => `${y}, ${s}`));
    });
    return [note, Number(n), Number(m), labels.sort()];
  });
  eq(expanded, [...found].map(([note, f]) => [note, f.refs.size, 12, HORIZONS.filter((h) => f.views.has(h.id)).map((h) => h.label).sort()]),
    "c162: every line's views and count are the notes', in order of first sight");
  eq(expanded.map((l) => l[0]).filter((n) => !BORROWED.includes(n)), [], "c162: every listed text is one of the twelve borrowings, unchanged");

  const withFiles = reportText(full, { files: [{ label: "Excel workbook", where: "https://example/x" }], filesNote: "A made note on the files." });
  const at = ["## Files", "A made note on the files.", "## Flags", "## Method and limits"].map((s) => withFiles.indexOf(s));
  ok(at.every((i) => i > 0) && at.join() === [...at].sort((a, b) => a - b).join(), "c162: the flags come after the files and their note, before the method");
}

// ---------------------------------------------------------------- 4. made cases, on copies of the result
{
  const bare = structuredClone(full);
  for (const a of bare.assets) for (const z of Object.values(a.scores)) for (const s of Object.values(z)) if (s) delete s.notes;
  const withNote = (note, hazard, views) => {
    const r = structuredClone(bare);
    for (const v of views) { const s = r.assets[0].scores[hazard][v]; if (s) s.notes = [note]; }
    return r;
  };
  const every = HORIZONS.map((h) => h.id);
  for (const [label, result] of [
    ["notes removed", bare],
    ["the 1 km river map note only", withNote("River flood: the 1 km Aqueduct map is used here (a made reason)", "river_flood", every)],
    ["a scenario order note only", withNote("Rainfall: scored lower than under SSP2-4.5 (made)", "precipitation_change", every)],
  ]) {
    const text = reportText(result);
    eq([firstColumn(text), text.includes(STAR), flagsOf(text), text.includes("## Portfolio by scenario and horizon\n| View |")], [labelled([]), false, null, true],
      `c162 ${label}: no star, star line or Flags, and the table follows its heading`);
  }
  for (const [label, note, hazard, views, want] of [
    ["the 90 m note on one asset", BORROWED[11], "river_flood", futures, "SSP1-2.6, SSP2-4.5, SSP5-8.5, RCP2.6, RCP4.5, RCP8.5 (2030, 2050, 2100)"],
    ["uneven years", BORROWED[0], "river_flood", ["ssp126_2100", "rcp26_2050", "rcp26_2100"], "SSP1-2.6 (2100); RCP2.6 (2050, 2100)"],
    ["a note on Today", BORROWED[0], "river_flood", ["today", "ssp126_2050"], "Today; SSP1-2.6 (2050)"],
  ]) {
    const text = reportText(withNote(note, hazard, views));
    eq([firstColumn(text), flagsOf(text)], [labelled(views), [CLOSING, `- ${note} (1 of 12 assets): ${want}`]], `c162 ${label}: one line, and a star on its views`);
  }

  const one = reportText({ ...full, assets: full.assets.slice(0, 1) });
  ok(flagsOf(one).length > 1 && flagsOf(one).slice(1).every((l) => l.includes(" (1 of 1 asset): ")), "c162: one located asset reads \"1 of 1 asset\"");

  const none = reportText((await screen([{ ref: "X1", name: "Nowhere", value: "900000000", revenue: "5000000" }])).full);
  eq([none.includes(STAR), flagsOf(none), none.includes("## Portfolio by scenario and horizon"), none.includes(UNVALUED)], [false, null, false, false], "c162: no asset located: no star line, no Flags, no portfolio section (c178), no line on values");
}

// ---------------------------------------------------------------- 5. part-filled and unvalued lists
{
  const nowhere = { ref: "X1", name: "Nowhere", value: "900000000", revenue: "5000000" };
  const blankP04 = (extra) => rows.map((r) => (r.ref === "P04" ? { ...r, value: "", ...extra } : r));
  const near = (a, b) => Math.abs(a - b) <= 0.001 * Math.abs(b) + 1;   // the result's rounding
  eq([PART.length, UNVALUED.length], [244, 136], "c162: the two lines have the spec review's lengths");
  ok(A.P04.risk.per.today.eal > 0, "c162: P04 has damage to leave out");
  for (const [label, list] of [["P04 with a revenue", blankP04({})], ["P04 with no revenue", blankP04({ revenue: "" })], ["and an asset not located", [...blankP04({}), nowhere]]]) {
    const r = (await screen(list)).full, text = reportText(r), p = portfolio(text), s = r.summary;
    const located = r.assets.filter((a) => a.location), p04 = located.find((a) => a.ref === "P04");
    eq(p.above, [STAR, PART, ""], `c162 ${label}: the whole part-filled line, 11 of 12`);
    eq([s.by_horizon.today.high_value_share, p.rows[2][p.rows[0].indexOf("Value at High or above")]], [34, "34%"], `c162 ${label}: 34% at High or above today`);
    const damage = located.filter((a) => a !== p04).reduce((t, a) => t + a.risk.per.today.eal, 0);
    const disruption = located.reduce((t, a) => t + (a.risk.per.today.disruption || 0), 0);
    ok(p04.risk.per.today.eal === null && near(s.by_horizon.today.annual_loss, damage + disruption), `c162 ${label}: the annual loss holds the other 11's damage and every revenue's disruption`);
    const own = located.reduce((t, a) => t + (a.risk.pv.ssp585.value_2050 || 0), 0), pv = p04.risk.pv.ssp585;
    ok(near(s.pv.ssp585.value_2050, own), `c162 ${label}: the present value is the sum of the assets' own`);
    ok(p04.revenue ? near(pv.value_2050, p04.revenue * pv.ops_years_2050) : pv.value_2050 === null, `c162 ${label}: P04's present value is its disruption alone, or nothing`);
  }
  eq(portfolio(reportText((await screen([...rows, { ref: "X2", name: "Nowhere" }])).full)).above, [STAR, ""], "c162: all located assets valued: no line");

  const revenues = (await screen(rows.map((r) => ({ ...r, value: "" })))).full;
  eq(portfolio(reportText(revenues)).above, [STAR, UNVALUED, ""], "c162: no values, revenues given: the disruption-only line");
  const nothing = (await screen(rows.map((r) => ({ ...r, value: "", revenue: "" })))).full;
  eq(portfolio(reportText(nothing)).above, [STAR, ""], "c162: no values and no revenues: no line");
}

// ---------------------------------------------------------------- 6 and 8. the short summary, and no em dash
{
  eq([times(res.text, BASIS_NOTE), res.text.includes(`This is an indicative, desk-based screening at single points. ${BASIS_NOTE} The result card shows`)], [1, true],
    "c162: the short summary has the basis sentence once, between the two sentences that were there");
  ok(res.text.includes("for SSP and RCP scenarios to 2100, a map, and CSV, Excel and PDF downloads.") && !res.text.includes("generic damage curves"), "c162: the card sentence stays and the old words are gone");
  eq([res.text.includes("## "), res.text.includes("*"), flagsOf(res.text)], [false, false, null], "c162: the short summary has no heading, star or flags");
  const dash = String.fromCharCode(0x2014);
  eq([md.includes(dash), res.text.includes(dash)], [false, false], "c162: no em dash in either text");
}
