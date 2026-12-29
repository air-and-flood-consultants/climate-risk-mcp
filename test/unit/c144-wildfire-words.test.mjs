// c144: the fire weather ratio prints as stored (two decimals) in the wildfire note and the hazard PDF, and the wildfire words
// no longer describe a rule that no shipped square takes (Climate/specs c144). No score, band, damage or money figure changes.
// The window test (4) takes the place of the three wildfire BASE_SHA hashes of test/unit.mjs: it works each square out from the
// raw cell, with the cuts written here and not imported.
import { readFileSync, readdirSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { ok, eq, sample } from "./check.mjs";
import { climateScores, wildfireRaised, fireRatio, BAND_MEASURES, HAZARDS } from "../../src/hazards.js";
import { hazardWindow, CLIMATE_CAPTION } from "../../src/window.js";
import { Reader, GRIDS, climWindowGeometry } from "../../src/grids.js";
import { METHOD } from "../../src/screen.js";
import { hazardPdfModel, FIGURES } from "../../src/report.js";
import { HORIZONS } from "../../src/config.js";

const H = (id) => HORIZONS.find((h) => h.id === id);
const WILDFIRE = HAZARDS.find((z) => z.id === "wildfire");
const RCP_FLAG = "RCP: fire weather from the matching SSP (no open CMIP5 fire weather)";
const dense = (popd) => `The square averages ${Math.floor(popd + 1e-9)} people per km2, so much of this burning may be outside the built-up area: the damage is lowered for this, the score is not; a site at the edge of the built-up area can face more`;

// 1. The print rule: every stored ratio prints as itself, and reads 1.5 or more exactly when it is 1.5 or more.
{
  const bad = [];
  for (let i = 0; i <= 500; i++) {      // to 5.00: the largest stored ratio is 4.86 (c280)
    const q = i / 100;
    if (fireRatio(q) !== q || (fireRatio(q) >= 1.5) !== (q >= 1.5)) bad.push(q);
  }
  eq(bad, [], "c144: every ratio from 0.00 to 5.00 in steps of 0.01 prints as stored");
  eq(fireRatio(1.4999), 1.49, "c144: a ratio just under 1.5 does not print as 1.5");
}

// 2. The note, on made cells: band 2 (8 fire years) at ratios either side of the threshold, and band 5.
{
  const cell = (more) => ({ tas_hist: 10, fire_bf: 0.001, fire_yrs: 8, popd: 10, ...more });
  const seen = (c) => { const h = H("ssp245_2050"), w = climateScores(c, h, ["wildfire"]).wildfire; return [w.score, wildfireRaised(c, h), w.note]; };
  eq([1.45, 1.46, 1.49, 1.5, 1.53].map((q) => seen(cell({ fwi_245_2050: q }))), [
    [2, 0, "Fire weather days x1.45 on 1995-2014"], [2, 0, "Fire weather days x1.46 on 1995-2014"], [2, 0, "Fire weather days x1.49 on 1995-2014"],
    [3, 1, "Raised one band: fire weather days x1.5 on 1995-2014"], [3, 1, "Raised one band: fire weather days x1.53 on 1995-2014"],
  ], "c144: the note either side of the 1.5 that raises a band");
  eq(seen(cell({ fire_bf: 0.06, fwi_245_2050: 1.7 })), [5, 0, "Fire weather days x1.7 on 1995-2014"], "c144: at Very high the note has the ratio and no raise");
}

const { env, res, A } = await sample();

// 3. The sample. The PDF's table prints no 2100 view of SSP2-4.5 or RCP4.5, so Jakarta's figure there is read through the
// column's own formatter.
{
  const column = FIGURES.wildfire[1];
  eq(column.label, "Fire weather days, x 1995-2014", "c144: the column of the ratio");
  eq([column.fmt(1.46), column.fmt(1.7)], ["1.46", "1.70"], "c144: the column has two decimals");
  for (const v of ["ssp245_2100", "rcp45_2100"]) {
    const s = A.P12.scores.wildfire[v];
    eq([s.score, s.impact.fwi_ratio, s.note.includes("Raised"), s.note.startsWith("Fire weather days x1.46 on 1995-2014")], [2, 1.46, false, true], `c144: Jakarta ${v} is not raised and says x1.46`);
  }
  const phoenix = A.P05.scores.wildfire.ssp245_2100;
  eq([phoenix.score, phoenix.note.startsWith("Raised one band: fire weather days x1.53 on 1995-2014")], [3, true], "c144: Phoenix at 2100 under SSP2-4.5 is raised and says x1.53");

  const VIEWS = ["today", "ssp126_2050", "ssp245_2050", "ssp585_2050", "ssp585_2100", "rcp45_2050", "rcp85_2050"];
  const assets = res.full.assets.filter((a) => a.overall);
  let same = 0, today = 0;
  const bad = [];
  for (const a of assets) {
    const model = hazardPdfModel(res.full, a, "wildfire");
    eq(model.figures.rows.map((r) => r.view), VIEWS, `c144: ${a.ref}: the seven views of the PDF's table`);
    for (const v of VIEWS) {
      const s = a.scores.wildfire[v], shown = model.figures.rows.find((r) => r.view === v).cells[1], said = (s.note || "").match(/fire weather days x([\d.]+) on/i);
      if (v === "today") { if (s.impact.fwi_ratio == null && shown === "-" && !said) today++; else bad.push(`${a.ref} ${v}`); continue; }
      if (said && Number(said[1]) === s.impact.fwi_ratio && Number(shown) === s.impact.fwi_ratio && shown === s.impact.fwi_ratio.toFixed(2)) same++;
      else bad.push(`${a.ref} ${v}: note ${said?.[1]}, PDF ${shown}, ratio ${s.impact.fwi_ratio}`);
    }
  }
  eq([assets.length, today, same, bad], [12, 12, 72, []], "c144: the PDF cell, the number in the note and fwi_ratio are one figure, and Today has none");
}

// 4. The wildfire window reply at the three sites whose hashes it replaces.
{
  const reader = new Reader(env);
  const KEYS = ["hazard", "grid", "rows", "cols", "res", "n", "r0", "c0", "north", "west", "measures", "fixed", "views", "notes", "legend", "measure", "source", "licences", "changed"];
  const PAIR = { "26": "126", "45": "245", "85": "585" };
  const cut = (x, d) => (x == null ? null : Math.floor(x * 10 ** d + 1e-9) / 10 ** d);
  // today's band from the burnt share and the years with fire, or 0 where the square has no score
  const todayBand = (c) => (!c || c.tas_hist == null || c.fire_bf == null ? 0
    : c.fire_bf >= 0.05 ? 5 : c.fire_bf >= 0.015 ? 4 : c.fire_bf >= 0.005 ? 3 : c.fire_bf >= 0.0005 || c.fire_yrs >= 8 ? 2 : 1);
  // one square in one view: the band, the raised digit, the flag and the note
  const square = (c, h) => {
    const s0 = todayBand(c);
    if (!s0) return { band: 0, raised: 0, flags: [], note: null };
    const q = h.family ? c[`fwi_${h.family === "rcp" ? PAIR[h.scenario] : h.scenario}_${h.year}`] : null;
    const raised = q != null && s0 >= 2 && s0 <= 4 && q >= 1.5 ? 1 : 0, band = s0 + raised;
    const words = [];
    if (q != null) words.push(`${raised ? "Raised one band: fire" : "Fire"} weather days x${q} on 1995-2014`);
    if (band >= 4 && c.popd != null && c.popd >= 1500) words.push(dense(c.popd));
    return { band, raised, flags: h.family === "rcp" && q != null ? [RCP_FLAG] : [], note: words.join(". ") || null, noRatio: h.family != null && q == null };
  };

  eq(HORIZONS.length, 19, "c144: 19 views");
  for (const ref of ["P02", "P03", "P11"]) {
    const { latitude: lat, longitude: lon } = A[ref].location;
    const reply = await hazardWindow(reader, lat, lon, "wildfire"), geo = climWindowGeometry(lat, lon, 8);
    eq(Object.keys(reply), KEYS, `c144: ${ref}: the keys of the window reply`);
    eq([reply.hazard, reply.grid, reply.rows, reply.cols, reply.res, reply.n, reply.r0, reply.c0, reply.north, reply.west],
      ["wildfire", "clim", 721, 1440, 0.25, 17, geo.r0, geo.c0, geo.north, geo.west], `c144: ${ref}: where the window sits`);
    const cells = [];
    for (let i = 0; i < 17; i++) for (let j = 0; j < 17; j++) cells.push(await reader.at("clim", geo.r0 + i, (((geo.c0 + j) % 1440) + 1440) % 1440));
    eq([Object.keys(reply.views), Object.keys(reply.notes)], [HORIZONS.map((h) => h.id), HORIZONS.map((h) => h.id)], `c144: ${ref}: the views`);
    const wrong = [];
    let noRatio = 0;
    for (const h of HORIZONS) {
      const want = cells.map((c) => square(c, h));
      noRatio += want.filter((w) => w.noRatio).length;
      const view = reply.views[h.id];
      eq(Object.keys(view), ["bands", "raised"], `c144: ${ref} ${h.id}: what a view holds`);
      want.forEach((w, k) => { if (view.bands[k] !== String(w.band) || view.raised[k] !== String(w.raised)) wrong.push(`${h.id} square ${k}`); });
      if (view.bands.length !== 289 || view.raised.length !== 289) wrong.push(`${h.id}: not 289 squares`);
      const mid = want[144];
      eq(reply.notes[h.id], [...mid.flags, ...(mid.note ? [`At the asset's square: ${mid.note}`] : [])], `c144: ${ref} ${h.id}: the notes`);
    }
    eq([noRatio, wrong.slice(0, 5)], [0, []], `c144: ${ref}: the band and the raised digit of all 289 squares in all 19 views`);
    const figure = (f) => cells.map((c) => (todayBand(c) ? f(c) : null));
    eq(reply.fixed, { burnt: figure((c) => cut(c.fire_bf * 100, 2)), fire_years: figure((c) => cut(c.fire_yrs, 0)), people: figure((c) => cut(c.popd, 0)) }, `c144: ${ref}: the popup's figures`);
    eq([reply.legend, reply.measure, reply.source, reply.measures, reply.licences, reply.changed],
      [WILDFIRE.bands, WILDFIRE.measure, WILDFIRE.source, BAND_MEASURES.wildfire, CLIMATE_CAPTION.wildfire.licences, CLIMATE_CAPTION.wildfire.changed], `c144: ${ref}: the words of the reply`);
  }
}

// 5. Fire weather in every climate tile on the disk: all 383 on a full copy, the test tiles on GitHub. A rebuild that drops the
// layers fails here, before its tiles are used.
{
  const g = GRIDS.clim, per = g.tile * g.tile, dir = new URL("../../public/grids/clim/", import.meta.url);
  const at = (name) => g.layers.findIndex((l) => l.name === name) * per;
  const tas = at("tas_hist"), fwi = ["126", "245", "585"].flatMap((s) => ["2030", "2050", "2100"].map((y) => at(`fwi_${s}_${y}`)));
  const files = readdirSync(dir).filter((f) => f.endsWith(".bin"));
  const lacking = [];
  for (const f of files) {
    const raw = gunzipSync(readFileSync(new URL(f, dir)));
    const v = new Int16Array(raw.buffer, raw.byteOffset, raw.length / 2);
    let n = 0;
    for (let k = 0; k < per; k++) if (v[tas + k] !== g.nodata && fwi.some((o) => v[o + k] === g.nodata)) n++;
    if (n) lacking.push(`${f}: ${n}`);
  }
  ok(files.length > 0 && tas >= 0 && fwi.every((o) => o >= 0), "c144: at least one climate tile, and the layers are there by name");
  eq(lacking.slice(0, 5), [], `c144: no square with a temperature lacks fire weather data (${files.length} tiles)`);
}

// 6. The words.
{
  ok(!CLIMATE_CAPTION.wildfire.changed.includes("warmer-and-drier"), "c144: the wildfire map's caption does not name the rule no shipped square takes");
  ok(!METHOD.scenarios.includes("no fire weather data"), "c144: the scenario text does not speak of sites without fire weather data");
  eq(METHOD.scenarios.split("the card flags these").length - 1, 1, "c144: the scenario text still says that the card flags the stand-ins");
  ok(WILDFIRE.impact.includes("the burnt share of the land within about 25 km"), "c144: the method text says what the burnt share is of");
  const text = readFileSync(new URL("../../docs/METHODOLOGY.md", import.meta.url), "utf8"), joined = text.replace(/\s+/g, " ");
  ok(!joined.includes("25 km burned fraction"), "c144: METHODOLOGY has no \"25 km burned fraction\"");
  ok(joined.includes("homes and other buildings burnt"), "c144: METHODOLOGY says homes and other buildings burnt");
  ok((text.split("\n").find((l) => l.startsWith("| Fire weather |")) || "").includes("| 2.5 degree, interpolated |"), "c144: the data table's fire weather row gives the source grid");
}
