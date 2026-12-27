// c064: the river flood limits say that small rivers are not modelled, and river band 1 says when the 1 km map has no value at the
// asset. Wording only: no score, damage, downtime or value at risk changes. What moves is METHOD.limits (a ninth item, and a sentence
// on the protection item), the river band 1 label and text, the text client's limits, and which limits the hazard PDFs print.
//
// Why: a Very low river score can mean "the river here is not in the model", or, on the 1 km map, "the map has no value here".
// Users read both as "safe".
//
// Out of this item, so not tested here: coastal flooding's bands and texts (only that band 1's are pinned; c149 changed them), the card (no src/app*
// file changes) and any river score or damage (c011's block of test/unit.mjs covers those).
import { gzipSync } from "node:zlib";
import { GRIDS, Reader } from "../../src/grids.js";
import { METHOD, LIMIT_HAZARDS, screenPortfolio } from "../../src/screen.js";
import { HAZARDS, HAZARD_IDS, scoreLocation } from "../../src/hazards.js";
import { assetClass } from "../../src/impacts.js";
import { PAGES } from "../../src/pages.js";
import { reportText } from "../../src/text.js";
import * as R from "../../src/report.js";
import { ok, eq, sample } from "./check.mjs";

const EM_DASH = String.fromCharCode(0x2014);
const NO_DATA = "No river flood data at this point (the 1 km river flood map has no value here, as on water or at the shore); scored Very low by default";
const QUALIFIED = "Not in the mapped 1-in-100-year river flood area (smaller rivers and streams are not mapped)";
const JUST_OUTSIDE = "Just outside the mapped 1-in-100-year river flood area (within about 1 km)";
const COASTAL_BAND_1 = "Not in the mapped 1-in-100-year coastal flood area (the 1 km map can miss low built-up coasts; check the national or local flood map)";
const COASTAL_NO_VALUE = "No coastal flood data here (the 1 km map has no value, as over water); scored Very low by default; check the national or local flood map";   // c242
const { env, res, A } = await sample();
const full = res.full;

// 1. The wording
const [, , limProtect, limRiver] = METHOD.limits;
eq(METHOD.limits.length, 13, "METHOD.limits has thirteen items");
ok(["500 km2", "a Very low river flood score can mean", "Earth Engine data catalogue advises", "not suitable for", "backwater", "bridges, levees and weirs",
  "no flood is mapped within about 1 km", "no river flood data"].every((s) => limRiver.includes(s)), "limits item 4 says small rivers are not modelled, the catalogue's advice, and the no-data rule");
ok(!limRiver.includes("WRI says") && !limRiver.includes("The data provider"), "limits item 4 does not credit the advice to WRI or to the data provider");
ok(limProtect.includes("today's return period") && limProtect.includes("defences kept at today's height"), "limits item 3 says the protection standard is held at today's return period (c062)");
const river = HAZARDS.find((h) => h.id === "river_flood"), coast = HAZARDS.find((h) => h.id === "coastal_flood");
ok(river.bands[0].endsWith("(smaller rivers and streams are not mapped)"), `river band 1's label says smaller rivers and streams are not mapped (${river.bands[0]})`);
eq(coast.bands[0], "Not in the mapped flood area and none within about 1 km (the 1 km map can miss low built-up coasts)", "coastal band 1's label (c149)");

// 2. scoreLocation on synthetic input: no land, so only the two flood scores. `river` is the 1-in-100-year layer's six depths (2 to 1000
// years), `undefined` for no layer at all, and `near` the highest 1-in-100-year depth within about 1 km.
const CTX = { cls: assetClass("Office"), region: "EU", vHalf: 0, protRiv: 0, protCoast: 0 };
const nulls = Array(6).fill(null), zeros = Array(6).fill(0);
const today = (riv, near, cst = nulls) => scoreLocation(null, { r: riv === undefined ? {} : { hist: riv }, c: { hist: cst } }, { riv_hist: near, coast_hist: 0 }, {}, CTX);
const a = today(nulls, 0).river_flood.today, b = today(zeros, 0).river_flood.today, c = today(nulls, 0.5).river_flood.today, d = today(undefined, 0).river_flood.today;
eq([a.score, a.value, a.text, a.impact.ead], [1, 0, NO_DATA, 0], "river, no value at the cell and no flood within about 1 km: Very low, the no-data text, no damage");
eq([b.score, b.value, b.text], [1, 0, QUALIFIED], "river, dry at the cell (0, not no data): Very low, the qualified text");
eq([c.score, c.value, c.text], [2, 0, JUST_OUTSIDE], "river, no value at the cell but flood within about 1 km: Low, the text as it was");
eq([d.score, d.value, d.text], [1, 0, QUALIFIED], "river, no layer at all (not null): the qualified text");
const e = today(zeros, 0, nulls).coastal_flood.today, e0 = today(zeros, 0, zeros).coastal_flood.today;
eq([e.score, e.text, e0.score, e0.text], [1, COASTAL_NO_VALUE, 1, COASTAL_BAND_1], "coastal: no value takes c242's no-data text, 0 keeps coastal band 1's text; both score 1");
const f = today([null, null, null, null, null, 2.6], 0).river_flood.today, f0 = today([0, 0, 0, 0, 0, 2.6], 0).river_flood.today;
eq([f.text, f.score, f.value, f.impact], [NO_DATA, f0.score, f0.value, f0.impact], "river, no value at 100 years but 2.6 m at 1000: the no-data text; score, value and impact as with every null written as 0");
ok(f.impact.ead > 0, `river, 2.6 m at 1000 years: the damage is still counted (ead ${f.impact.ead})`);

// 3. The 90 m path never gives the no-data text, and the Aqueduct fallback at a cell with no value does. The stand-in for the FLOOD_JRC
// binding holds synthetic tiles in memory (the same shape as c011's in test/unit.mjs, which is local to that block).
const JG = GRIDS["flood-jrc"], JP = JG.tile * JG.tile;
const keyOf = (ty, tx) => `${JG.prefix}${ty}-${tx}.bin`;
const tileOf = (cells) => {                          // cells: [row, col, seven depth bytes, flag byte] inside one 240 x 240 tile
  const t = new Uint8Array(JP * JG.layers);
  for (const [r, col, dep, flag] of cells) { dep.forEach((v, i) => { t[i * JP + r * JG.tile + col] = v; }); t[7 * JP + r * JG.tile + col] = flag; }
  return gzipSync(t);
};
const withJrc = (tiles) => ({ ...env, FLOOD_JRC: { async get(key) { const v = tiles.get(key); return v ? { arrayBuffer: async () => v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength) } : null; } } });
// The tiles that put `flag` on the cell at (lat, lon) and its eight neighbours, depth 0 (a cell can sit at a tile edge).
const flagged = (lat, lon, flag) => {
  const { r, c: col } = Reader.jrcCell(lat, lon), byTile = new Map();
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    const rr = r + dr, cc = col + dc, key = keyOf(Math.floor(rr / JG.tile), Math.floor(cc / JG.tile));
    if (!byTile.has(key)) byTile.set(key, []);
    byTile.get(key).push([rr % JG.tile, cc % JG.tile, [0, 0, 0, 0, 0, 0, 0], flag]);
  }
  return new Map([...byTile].map(([key, cells]) => [key, tileOf(cells)]));
};
const riverToday = (run) => run.assets[0].scores.river_flood.today;

{ // Rotterdam P02: Aqueduct is dry at 100 years; one tile of depth 0 and flag 0 round the asset's cell, so the 90 m map is used and reads dry
  const row = { name: "Rotterdam port warehouse", latitude: 51.952, longitude: 4.045, type: "Warehouse" };
  const jc = Reader.jrcCell(row.latitude, row.longitude);
  const tiles = new Map([[keyOf(Math.floor(jc.r / JG.tile), Math.floor(jc.c / JG.tile)), tileOf([[jc.r % JG.tile, jc.c % JG.tile, [0, 0, 0, 0, 0, 0, 0], 0]])]]);
  const run = await screenPortfolio([row], withJrc(tiles), {}), s = riverToday(run);
  eq([run.assets[0].ctx.riverMap, s.score, s.value, s.text], ["jrc90", 1, 0, QUALIFIED], "Rotterdam P02 on the 90 m map at depth 0: Very low, the qualified text, never the no-data text");
}
{ // Sydney P10: Aqueduct has no value at its cell (255); the 90 m map shows permanent water round the asset, so Aqueduct is kept and the text says no data
  const row = { name: "Sydney office", latitude: -33.8615, longitude: 151.201, type: "Office" };
  const run = await screenPortfolio([row], withJrc(flagged(row.latitude, row.longitude, 2)), {}), s = riverToday(run), x = run.assets[0].ctx;
  eq([x.riverMap, x.riverReason, s.score, s.value, s.text], ["aqueduct1km", "water", 1, 0, NO_DATA], "Sydney P10 on Aqueduct (the 90 m map shows water here): Very low, the no-data text");
  ok((s.notes || []).includes("River flood: the 1 km Aqueduct map is used here (the 90 m map shows permanent water here)"), `Sydney P10: the map note is kept (${JSON.stringify(s.notes)})`);
}

// 4. The sample run without the binding: every asset is on Aqueduct (reason no_tiles). Only P10 has no value at its cell and no flood near.
eq([A.P10.scores.river_flood.today.text, A.P02.scores.river_flood.today.text], [NO_DATA, QUALIFIED], "sample portfolio: P10 Sydney has the no-data text, P02 Rotterdam the qualified text");
eq([A.P12.scores.river_flood.today.score, A.P12.scores.river_flood.today.text, A.P04.scores.river_flood.today.score, A.P04.scores.river_flood.today.text],
  [2, JUST_OUTSIDE, 3, "Up to 0.4 m deep in a 1-in-100-year river flood"], "sample portfolio: P12 Jakarta (no value at its cell, flood within about 1 km) and P04 Houston keep their texts");
eq(Object.values(A).filter((x) => x.scores?.river_flood.today.text === NO_DATA).map((x) => x.ref), ["P10"], "sample portfolio: only P10 gets the no-data text today");
// the same checks over every view: the no-data text appears only where the score is 1, and never beside a flood within about 1 km or a depth
let views = 0;
for (const x of Object.values(A)) for (const [id, s] of Object.entries(x.scores?.river_flood || {})) {
  if (s?.text !== NO_DATA) continue;
  views++;
  ok(s.score === 1 && s.value === 0, `sample portfolio: ${x.ref} ${id} has the no-data text but scores ${s.score}, value ${s.value}`);
}
ok(views > 0, "sample portfolio: the no-data text is reached in a view");

// 5. Where the wording appears: the public method page, the text client, the em dash rule
ok(PAGES.method.includes("Small rivers and streams are not in the river flood maps.") && PAGES.method.includes(river.bands[0]), "PAGES.method: the new limits item and river band 1's label");
const md = reportText(full);
ok(["500 km2", "90 m river flood grids", "Earth Engine data catalogue advises"].every((s) => md.includes(s)), "text client: the limits mention the 90 m river grids, the 500 km2 limit and the catalogue's advice");
const dashed = [...HAZARDS.flatMap((h) => h.bands), ...METHOD.limits, a.text, b.text].filter((s) => s.includes(EM_DASH));
eq(dashed, [], "no em dash in any hazard band label, the thirteen limits items or the two new river band 1 texts");

// 6. The hazard PDFs print the limits that apply to their hazard (LIMIT_HAZARDS, c004's tags by position), so a new limit has to be tagged
eq(LIMIT_HAZARDS.length, METHOD.limits.length, "LIMIT_HAZARDS has a tag for each of the thirteen limits");
eq(LIMIT_HAZARDS[3], ["river_flood"], "LIMIT_HAZARDS: the small rivers item applies to river flooding only");
const assets = full.assets.filter((x) => x.overall), pdfLimits = (h) => R.hazardPdfModel(full, assets[0], h).limits;
eq(HAZARD_IDS.filter((h) => pdfLimits(h).includes(limRiver)), ["river_flood"], "the small rivers item is printed by the river flood PDF and by no other hazard's");
ok(pdfLimits("river_flood").includes(limProtect), "the river flood PDF also prints the protection item");
for (const h of ["coastal_flood", "sea_level_rise", "tropical_cyclone"]) ok(!pdfLimits(h).includes(limRiver), `the ${h} PDF does not print the small rivers item`);
ok(pdfLimits("tropical_cyclone").some((t) => t.includes("Wind covers tropical cyclones only")), "the tropical cyclone PDF prints the wind item");
ok(pdfLimits("coastal_flood").some((t) => t.includes("leave out waves")), "the coastal flood PDF prints the coastal maps item");
ok(!pdfLimits("coastal_flood").some((t) => t.includes("Wind covers tropical cyclones only")) && !pdfLimits("tropical_cyclone").some((t) => t.includes("leave out waves")),
  "the wind item and the coastal maps item stay with their own hazards");
