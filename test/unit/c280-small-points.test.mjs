// c280: the small points left by the reviews of c144, c240, c270, c271, c282 and c285. The portfolio PDF's heading is held in
// test/unit.mjs. Here: the clause on defences that fail below their standard, where it is printed and what the engine does; the
// spelling "burnt"; two sentences of METHODOLOGY; and two notes of docs/damage-curves.json. Spec: Climate/specs/c280.
import { readFileSync } from "node:fs";
import { METHOD } from "../../src/screen.js";
import { makeDoc } from "../../src/report.js";
import { floodImpact, assetClass } from "../../src/impacts.js";
import { REPORT } from "../../src/config.js";
import { ok, eq, sample } from "./check.mjs";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const flat = (t) => t.replace(/\s+/g, " ");
const times = (t, s) => t.split(s).length - 1;

// 1. The limit, wrapped as report.js `para` wraps it in the PDFs: "- " in front, Helvetica at 8.2 points, the width between margins
{
  const held = METHOD.limits.filter((t) => t.includes("a breach or failure in a smaller flood is not counted"));
  eq(held.length, 1, "c280: exactly one limit says that a breach or failure in a smaller flood is not counted");
  const { res } = await sample();
  const d = await makeDoc({ result: res.full, reportId: "TESTTESTTESTTEST", info: REPORT });
  const W = 841.89 - 2 * 36, lines = d.wrap(`- ${held[0] || ""}`, d.font, 8.2, W);
  eq(lines.length, 2, `c280: that limit takes two printed lines (the last is ${d.font.widthOfTextAtSize(lines.at(-1), 8.2).toFixed(2)} of ${W.toFixed(2)} points)`);
}

const method = read("docs/METHODOLOGY.md"), words = flat(method);

// 2. The same in METHODOLOGY, in the bullet on the protection standard
{
  const from = method.indexOf("- **Beyond the protection standard: all or nothing.**");
  const bullet = flat(method.slice(from, method.indexOf("\n- **", from + 1)));
  const sentences = ["Defences are taken to hold in every flood up to their standard.",
    "A breach or failure in a smaller flood is not counted, so a defended site can flood more often than the damage figure allows for."];
  ok(from > 0, "c280: METHODOLOGY has the bullet on the protection standard");
  eq(sentences.map((s) => [times(bullet, s), times(words, s)]), [[1, 1], [1, 1]], "c280: both sentences on defences stand in that bullet, once");
}

// 3. The rule the words state: nothing below the standard counts. P12's coast today, an industry curve in Asia (METHODOLOGY's
// example), and the same with no water at 2, 5, 10 and 25 years.
{
  const wet = [1.1, 1.2, 1.2, 1.2, 1.3, 1.4], rare = [0, 0, 0, 0, 1.3, 1.4];
  const of = (depths, protection) => {
    const i = floodImpact(depths, { cls: assetClass("Warehouse"), region: "AS", protection });
    return [i.ead, i.downtime_days, i.days_affected];
  };
  eq(of(rare, 100), of(wet, 100), "c280: with a standard of 100 years the floods of 2 to 25 years add nothing");
  ok(of(rare, 0)[0] < of(wet, 0)[0], `c280: with no standard they count (${of(rare, 0)[0]} against ${of(wet, 0)[0]})`);
}

// 4. "burnt" in AFC's own words; "burned" stays only in the product's name and the paper's title
{
  eq(words.match(/burned(?! area)/gi) || [], [], "c280: every \"burned\" in METHODOLOGY is followed by \"area\" (a source's own name)");
  ok(words.includes("GFED5 burned area") && words.includes("Multi-decadal trends and variability in burned area"),
    "c280: the product's name and the paper's title are as their sources write them");
  ok(!/burned/i.test(read("README.md")), "c280: the README has no \"burned\"");
}

// 5. Sea defences, and the fire weather data row
{
  ok(words.includes("It also takes no account of sea defences. Nor does it say who or what is exposed (Rasmussen et al. 2022, Introduction).")
    && !words.includes("leaves out sea defences"), "c280: the sea level factor takes no account of sea defences, and the paper is cited for exposure");
  const row = method.split("\n").find((l) => l.startsWith("| Fire weather |")) || "";
  ok(row.includes("as a ratio to 1995-2014, capped at 3 in the damage |"), "c280: the data table says the fire weather ratio is capped at 3 in the damage");
}

// 6. The damage curve file's two notes; no value changed, so the version stays
{
  const file = JSON.parse(read("docs/damage-curves.json"));
  const days = file.rows.find((r) => r.id === "wind-downtime-days").afc_change;
  ok(days.includes("times the class multiplier. Hazus's loss ratio is the building's. The engine reads the days at its own damage ratio, a share of the whole value the user gives."),
    "c280: the wind downtime row says whose loss ratio is whose");
  ok(file.about.includes("before any cap given in a rule row, except where an entry gives the cap."), "c280: the file's note says that some entries give the cap");
  eq(file.version, "1.0.0", "c280: the file's version");
}
