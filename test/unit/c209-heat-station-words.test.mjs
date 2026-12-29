// c209: today's count of days above 35 C is for a 25 km square and can be lower than a weather station in it records. The heat
// score's text says so where today's count is under 2 days, the square has at least 1 day a year above 30 C today and the view's
// heat score is Very low or Low; a new last limit, the text report, the README and METHODOLOGY say it too. Wording only: no
// score, band, count, damage or money figure changes, and no field is added.
//
// Why the checks are so literal: the public text must not claim more than the record holds (it can be lower, not that it is;
// Mumbai's square is mostly sea; the other stations AFC has checked are not published).
import { readFileSync } from "node:fs";
import { METHOD, LIMIT_HAZARDS } from "../../src/screen.js";
import { HAZARD_IDS, HEAT_STATION_WORDS, climateScores } from "../../src/hazards.js";
import { HORIZONS } from "../../src/config.js";
import { Reader } from "../../src/grids.js";
import { PAGES } from "../../src/pages.js";
import { reportText } from "../../src/text.js";
import * as R from "../../src/report.js";
import { ok, eq, sample } from "./check.mjs";

const EM_DASH = String.fromCharCode(0x2014);
const WORDS = "; today's count above 35 C is for a 25 km square and can be lower than at a weather station there: check the national weather service's record";
const REPORT_SENTENCE = "Today's days above 35 C are counted on 25 km squares and can be fewer than a weather station there records: check the national weather service's record.";
const README_SENTENCE = "Today's count of days above 35 C is for a square of about 25 km and can be lower than a weather station in it records. A Very low or Low heat score does not show that such days are rare at the site: check the national weather service's record.";
const TODAY = HORIZONS.find((h) => h.id === "today"), SSP = HORIZONS.find((h) => h.id === "ssp245_2050");

// 1. When the words appear, on made cells, for Today and an SSP view. `d` and `t` are today's days above 35 C and above 30 C
// (left out when null), `hi` the heat index days of both views and `later` the SSP view's days above 35 C.
const cell = (d, t, hi = 0, later = d ?? 0) => ({ tas_hist: 10, ...(d == null ? {} : { hd35_hist: d }), ...(t == null ? {} : { hd30_hist: t }), hi39_hist: hi, hd35_245_2050: later, hi39_245_2050: hi });
const heat = (c, h) => climateScores(c, h, ["extreme_heat"]).extreme_heat;
const has = (c) => [TODAY, SSP].map((h) => heat(c, h).text.includes(WORDS));
const YES = [true, true], NO = [false, false];
eq(HEAT_STATION_WORDS, { days35: 2, days30: 1 }, "c209: the rule's two numbers");
eq(WORDS.length, 142, "c209: the clause is 142 characters");
eq([has(cell(0, 5)), has(cell(1.9, 5)), has(cell(2, 5))], [YES, YES, NO], "c209: today's count above 35 C must be under 2 days (0 and 1.9, not 2)");
eq([has(cell(0, 1)), has(cell(0, 0.9))], [YES, NO], "c209: the square needs at least 1 day above 30 C today (1, not 0.9)");
eq([heat(cell(0, 5, 9), TODAY).score, has(cell(0, 5, 9)), heat(cell(0, 5, 10), TODAY).score, has(cell(0, 5, 10))], [2, YES, 3, NO], "c209: a heat index count that gives Low keeps the words, one that gives Medium does not");
eq([has(cell(null, 5)), has(cell(0, null))], [NO, NO], "c209: no words where either of today's counts has no value");
eq([heat(cell(0, 5, 0, 20), SSP).score, has(cell(0, 5, 0, 20))], [3, [true, false]], "c209: in a later view the score is that view's, the counts that bring the words are today's");
eq([heat(cell(0, 5, 0, 5), SSP).score, has(cell(0, 5, 0, 5))], [2, YES], "c209: a later view scored Low still carries the words about today's count");
eq(heat(cell(0, 5), TODAY), { score: 1, value: 0, text: `0 days a year above 35 C; 0 with a heat index of 39 C or more${WORDS}` }, "c209: the whole Today score, words and all");
eq(heat({ tas_hist: 10, hd35_hist: 1.9, hd30_hist: 1 }, TODAY).text, `1 day a year above 35 C${WORDS}`, "c209: the words follow a single day, with no heat index count");
eq(heat(cell(0, 5, 4), SSP).text, `0 days a year above 35 C; 4 with a heat index of 39 C or more (0 above 35 C in 1995-2014)${WORDS}`, "c209: in an SSP view the words come after the 1995-2014 figure");

// 2. The 12 sample assets, all 19 views: the words exactly where the rule holds, in the heat text only (a note would star the view)
const { env, res, A } = await sample();
const reader = new Reader(env), full = res.full;
const rule = (c, s) => c.hd35_hist != null && c.hd30_hist != null && c.hd35_hist < 2 && c.hd30_hist >= 1 && s.score <= 2;
let views = 0;
const wrong = [], elsewhere = [], today = [], later = [];
for (const a of Object.values(A)) {
  const c = await reader.point("clim", a.location.latitude, a.location.longitude);
  for (const h of HORIZONS) {
    const s = a.scores.extreme_heat[h.id];
    if (!s) continue;
    views++;
    const there = s.text.includes(WORDS);
    if (there !== rule(c, s) || there !== s.text.endsWith(WORDS)) wrong.push(`${a.ref} ${h.id}: score ${s.score}, ${s.text}`);
    if (there && h.id === "today") today.push(a.ref);
    if (there && h.id === "ssp585_2050") later.push(a.ref);
  }
  for (const id of HAZARD_IDS) for (const [v, s] of Object.entries(a.scores?.[id] || {})) {
    const said = [...(s?.notes || []), s?.note ?? "", id === "extreme_heat" ? "" : s?.text ?? ""];
    if (said.some((t) => t.includes("weather station"))) elsewhere.push(`${a.ref} ${id} ${v}`);
  }
}
eq([views, wrong], [12 * 19, []], "c209 sample assets, 19 views: the words appear exactly where the rule holds, at the end of the text");
eq(elsewhere, [], "c209: no note and no other hazard's text holds the words");
eq(today.sort(), ["P03", "P06", "P08", "P09", "P10", "P11", "P12"], "c209 sample assets today: seven get the words");
eq(later.sort(), ["P03", "P10", "P11", "P12"], "c209 sample assets 2050 SSP5-8.5: four get the words");
eq(A.P03.scores.extreme_heat.ssp585_2050.text, `0 days a year above 35 C; 4 with a heat index of 39 C or more (0 above 35 C in 1995-2014)${WORDS}`, "c209: Miami 2050 SSP5-8.5, the whole text");

// 3. The limit's Mumbai clause reads the data: the airport (Rasmussen 2026, Table 4) is in the Mumbai sample asset's square, which
// stores 0 days above 35 C. If a data change moves this, the clause must change too.
const mumbai = await reader.point("clim", A.P06.location.latitude, A.P06.location.longitude);
const airport = await reader.point("clim", 19.089, 72.868);
eq([mumbai.hd35_hist, airport.hd35_hist, airport.hd30_hist === mumbai.hd30_hist], [0, 0, true], "c209: the Mumbai square holds 0 days above 35 C, and the airport reads the same square");

// 4. The new limit: the twelfth (c199 added one before it, c106 two and c253 one after it), for extreme heat only
const limit = METHOD.limits[11];
eq([METHOD.limits.length, LIMIT_HAZARDS.length, LIMIT_HAZARDS[11]], [15, 15, ["extreme_heat"]], "c209: the twelfth limit, tagged extreme heat only");
ok(limit.startsWith("Today's count of days above 35 C is the median of climate models on squares of about 25 km, not a weather station's record"), "c209 limit: what the count is");
eq(["which is mostly sea", "it can be lower than a station in the square records", "Mumbai airport", "Rasmussen 2026", "ten hot United States stations chosen as test sites",
  "are not published yet", "is not known", "not every count does", "Very low or Low heat score", "check the national weather service's station record"].filter((s) => !limit.includes(s)), [], "c209 limit: what it says");
eq(["always", "elsewhere"].filter((s) => limit.includes(s)), [], "c209 limit: it does not say always, and does not say elsewhere");
const asset = full.assets.find((a) => a.ref === "P03");
eq(HAZARD_IDS.filter((h) => R.hazardPdfModel(full, asset, h).limits.includes(limit)), ["extreme_heat"], "c209 limit: printed by the extreme heat PDF and by no other hazard's");

// 5. The text report, the public method page, the README and METHODOLOGY
const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const flat = (s) => s.replace(/\s+/g, " ");
ok(reportText(full).includes(`${REPORT_SENTENCE} Working days lost to heat count people's lost working time only: `), "c209 text report: the sentence, with the one on people's lost time after it");
ok(PAGES.method.includes(limit), "c209 PAGES.method: the new limit");
ok(flat(read("README.md")).includes(README_SENTENCE), "c209 README: the limits say it");
const method = read("docs/METHODOLOGY.md");
const bullet = flat((method.split("- **Today's hot days can read low.**")[1] || "").split("\n- **")[0]);
eq(["That square is mostly sea", "Rasmussen (2026,", "AFC has not confirmed this", "All ten lie inside", "AFC's checks at other stations are not published yet", "not a measurement"].filter((s) => !bullet.includes(s)), [], "c209 METHODOLOGY: the weak spot bullet");
ok(flat(method).includes("From December 2026 (c209) the heat text also says that today's count above 35 C can be lower than at a weather station"), "c209 METHODOLOGY: section 4 says when the words appear");
eq([WORDS, REPORT_SENTENCE, README_SENTENCE, limit, bullet].filter((s) => s.includes(EM_DASH)), [], "c209: no em dash in any new text");
