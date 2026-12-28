// c229: the card's asset box printed all operations lost (downtime and working days lost to heat together) under
// "Downtime a year". The figure now has a cell of its own, "Operations lost". The card's own detailHtml is cut out of
// src/app.html and run, as c175-refused-point.test.mjs does.
import { readFileSync } from "node:fs";
import { screenPortfolio, buildResult } from "../../src/screen.js";
import { toCsv } from "../../src/exports.js";
import { LINKS } from "../../src/config.js";
import { ok, eq, sample } from "./check.mjs";

const cardSrc = readFileSync(new URL("../../src/app.html", import.meta.url), "utf8");
const fnSrc = (name) => (cardSrc.match(new RegExp(`^  function ${name}\\(.*\\}$`, "m")) || cardSrc.match(new RegExp(`^  function ${name}\\([^]*?^  \\}$`, "m")) || [""])[0];
const CARD_FNS = ["esc", "whyNot", "chip", "chipLabel", "horizon", "scenLabel", "fmtN", "fmtP", "fmtD", "detailHtml", "hazardPdfLine"];
eq(CARD_FNS.filter((n) => !fnSrc(n)), [], "c229: the card's functions under test were found in app.html");

// the card's asset panel for one full result, in any of its views
function card(full) {
  const S = { result: full, horizon: "today", fam: "ssp", scen: { ssp: "245", rcp: "45" }, sel: null, hp: { busy: null, status: "", error: false, url: {}, last: null, key: null } };
  const CFG = { bands: full.bands, hazards: full.hazards, horizons: full.horizons, years: full.years, scenarios: full.scenarios, families: full.families };
  const fns = new Function("S", "CFG", "BANDS", "HZ", `${CARD_FNS.map(fnSrc).join("\n")}\nreturn { detailHtml, fmtD, fmtP };`)(S, CFG, [null, ...full.bands], full.hazards);
  return {
    fmtD: fns.fmtD,
    fmtP: fns.fmtP,
    panel(a, view) {
      S.sel = a.i;
      S.horizon = view.id;
      if (view.family) { S.fam = view.family; S.scen[view.family] = view.scenario; }
      return fns.detailHtml();
    },
  };
}
// the boxes over the hazard table: [heading, figure, small line or null] for each, in order
const cells = (html) => {
  const box = (html.match(/<div class="varbox">([^]*?<\/div>)<\/div>/) || ["", ""])[1];
  return [...box.matchAll(/<div><span class="hint">([^<]*)<\/span><strong>([^]*?)<\/strong>(?:<small>([^]*?)<\/small>)?<\/div>/g)].map((m) => [m[1], m[2], m[3] ?? null]);
};

const { env, res, A } = await sample();
const full = res.full;
const view = (id) => full.horizons.find((h) => h.id === id);
const TODAY = view("today"), MID = view("ssp245_2050");
const c = card(full);
const HEADINGS = ["Expected damage a year", "Downtime a year", "Lost to heat", "Operations lost", "Present value of damage"];
const SMALL = "a year, downtime and heat together";

// ---------------------------------------------------------------- test 1: the cells, in order
eq(cells(c.panel(A.P05, MID)).map((x) => x[0]), HEADINGS, "c229 cells: P05 at 2050 SSP2-4.5 has five, in order");
eq(cells(c.panel(A.P05, TODAY)).map((x) => x[0]), HEADINGS.slice(0, 4), "c229 cells: today has the first four and no present value");

// ---------------------------------------------------------------- test 2: the words
{
  const [, down, , ops] = cells(c.panel(A.P05, MID));
  eq(down, ["Downtime a year", `${c.fmtD(A.P05.risk.per.ssp245_2050.downtime_days)} days`, null], "c229 words: the downtime cell holds the days alone");
  ok(!down.join("").includes("%"), "c229 words: no percentage in the downtime cell");
  eq(ops?.[2], SMALL, "c229 words: the new cell says what it holds");
  const old = full.assets.flatMap((a) => full.horizons.filter((h) => c.panel(a, h).includes("of operations")).map((h) => `${a.ref} ${h.id}`));
  eq(old, [], "c229 words: \"of operations\" is nowhere in any panel");
}

// ---------------------------------------------------------------- test 3: the figures, 12 samples and every view
eq(full.assets.length, 12, "c229 figures: the 12 samples");
for (const a of full.assets) {
  const wrong = full.horizons.filter((h) => {
    const R = a.risk.per[h.id];
    const want = [["Downtime a year", `${c.fmtD(R.downtime_days)} days`], ["Lost to heat", `${c.fmtD(R.heat_lost_days)} days`], ["Operations lost", c.fmtP(R.ops_loss_pct, 2)]];
    return JSON.stringify(cells(c.panel(a, h)).slice(1, 4).map((x) => x.slice(0, 2))) !== JSON.stringify(want);
  }).map((h) => h.id);
  eq(wrong, [], `c229 figures: ${a.ref} has its three figures in their cells in every view (the views that do not)`);
}

// ---------------------------------------------------------------- test 4: the three kinds of asset
{
  // a warehouse in Phoenix: much heat, little downtime
  const R = A.P05.risk.per.ssp245_2050;
  ok(R.heat_lost_days > 0 && R.ops_loss_pct > 0, "c229 kinds: P05 loses working days to heat");

  // P12's point as a home: no heat loss, so all of the operations lost is downtime
  const rows = [{ name: "Jakarta home", city: "Jakarta", country: "Indonesia", latitude: -6.105, longitude: 106.88, type: "Residential" }];
  const homes = buildResult(await screenPortfolio(rows, env, {}), "2026-12-03").full;
  const c3 = card(homes), home = homes.assets[0];
  eq(home.class.key, "residential", "c229 kinds: the Jakarta home is residential");
  for (const h of [TODAY, MID]) {
    const [, , heat, ops] = cells(c3.panel(home, h));
    eq(heat?.[1], "0 days", `c229 kinds: a home loses no working days to heat (${h.id})`);
    ok(home.risk.per[h.id].ops_loss_pct > 0 && ops?.[1] !== "0.00%", `c229 kinds: and has operations lost above zero (${h.id}): ${ops?.[1]}`);
  }

  // a stand-in with none of the three
  const none = { ...A.P05, risk: { ...A.P05.risk, per: { ...A.P05.risk.per, ssp245_2050: { ...R, downtime_days: 0, heat_lost_days: 0, ops_loss_pct: 0 } } } };
  eq(cells(card({ ...full, assets: [none] }).panel(none, MID)).slice(1, 4).map((x) => x[1]), ["0 days", "0 days", "0.00%"], "c229 kinds: all three at zero");
}

// ---------------------------------------------------------------- test 5: one name in the card and the CSV
{
  const head = toCsv(full, LINKS.exportFooter).replace(/^\uFEFF/, "").split("\r\n")[0].split(",");
  const heading = cells(c.panel(A.P05, MID))[3]?.[0];
  ok(head.includes(`${heading} %`), `c229 names: the CSV has a column "${heading} %"`);
}
