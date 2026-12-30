// c283: the coastal reading at a point, made from the squares round it. Spec: Climate/specs/c283 (Test plan, parts 2 to 7).
// Where the asset's own square is wet at 1 in 100, the reading is the mean of the wet squares among the nine. Made-up
// squares and the 12 sample assets only.
import { Reader, GRIDS, coastReading, floodWindowGeometry } from "../../src/grids.js";
import { floodWindowReply } from "../../src/window.js";
import { ok, eq, sample } from "./check.mjs";

const { env, A } = await sample();
const reader = new Reader(env);
const g = GRIDS.flood, I100 = g.rps.indexOf(100), N = 41, OWN = 20 * N + 20;
const byte = (d) => (d == null ? g.nodata : Math.round(d * g.scale));
const assets = Object.values(A).map((a) => ({ ref: a.ref, lat: a.location.latitude, lon: a.location.longitude }));

// ---------------------------------------------------------------- 7: the 12 sample assets
{
  const coast = [], river = [], map = [];
  for (const { ref, lat, lon } of assets) {
    const { r, c } = Reader.cell(g, lat, lon), point = await reader.floodPoint(lat, lon), own = await reader.floodAt("c", r, c);
    const neverWet = g.layers.every((name) => !(own[name][I100] > 0));
    if (neverWet && JSON.stringify(point.c) !== JSON.stringify(own)) coast.push(ref);
    if (JSON.stringify(point.r) !== JSON.stringify(await reader.floodAt("r", r, c))) river.push(ref);
    const win = await floodWindowReply(reader, lat, lon);
    win.layers.forEach((name, li) => { if (win.coastal[li * N * N + OWN] !== byte(point.c[name][I100])) map.push(`${ref} ${name}`); });
  }
  eq([assets.length, coast], [12, []], "c283 7: a sample asset whose own square is never wet keeps that square's coastal curves");
  eq(river, [], "c283 7: the river curves floodPoint gives are those of the asset's own square");
  eq(map, [], "c283 7: the middle coastal byte of floodWindowReply is the depth floodPoint gives, in every layer");
}

// ---------------------------------------------------------------- 2: nine made-up squares, worked by hand
// A square's curve from its 1-in-100 depth d: the two most frequent events dry, then d, d, d and d + 0.5 at 1 in 1,000.
const curve = (d) => (d == null ? Array(6).fill(null) : d === 0 ? [0, 0, 0, 0, 0, 0] : [0, 0, d, d, d, Math.round((d + 0.5) * 10) / 10]);
const square = (d, later = {}) => Object.fromEntries(g.layers.map((name) => [name, curve(name in later ? later[name] : d)]));
const nineOf = (list) => list.map((d) => square(d));
const every = (c) => Object.fromEntries(g.layers.map((name) => [name, c]));
{
  // own 0.4, three more wet (1.0, 2.0, 0.2), three dry, two with no value: (0.4 + 1.0 + 2.0 + 0.2) / 4 = 0.9, and at 1 in
  // 1,000 (0.9 + 1.5 + 2.5 + 0.7) / 4 = 1.4
  eq(coastReading(nineOf([1.0, 0, null, 2.0, 0.4, 0, null, 0.2, 0])), every([0, 0, 0.9, 0.9, 0.9, 1.4]), "c283 2: own wet, the mean of the wet squares; dry and no-value squares are not counted");
  eq(coastReading(nineOf([3.0, 3.0, 3.0, 3.0, 0, 3.0, 3.0, 3.0, 3.0])), every([0, 0, 0, 0, 0, 0]), "c283 2: own dry, wet neighbours are not read");
  eq(coastReading(nineOf([3.0, 3.0, 3.0, 3.0, null, 3.0, 3.0, 3.0, 3.0])), every(Array(6).fill(null)), "c283 2: own with no value stays no value");
  eq(coastReading(nineOf([0, 0, 0, 0, 0.7, 0, null, 0, 0])), every([0, 0, 0.7, 0.7, 0.7, 1.2]), "c283 2: own the only wet square, its own curve");
  eq(coastReading(nineOf([0, 0, 0, 0.3, 0.2, 0, 0, 0, 0]))[g.layers[0]][I100], 0.3, "c283 2: a mean of 0.25 m is rounded up to 0.3, as the tiles step in 0.1 m");
  eq(coastReading([null, null, null, ...nineOf([1.0, 0.4, 0, 0, 0, 0])]).hist[I100], 0.7, "c283 2: a row past a pole is left out");
  const gap = square(1.0);
  gap.hist = [0, 0, null, 1.0, 1.0, 1.5];
  eq(coastReading([square(0), square(0), square(0), gap, square(1.0), square(0), square(0), square(0), square(0)]).hist, [0, 0, 0.5, 1.0, 1.0, 1.5], "c283 2: a square with no value at one return period counts as 0 there");
}

// ---------------------------------------------------------------- 6: a 0 reading on a square with no value stays no value
{
  const own = square(1.0);
  own.hist = [null, 0, 1.0, 1.0, 1.0, 1.5];
  eq(coastReading([square(0), square(0), square(0), square(1.0), own, square(0), square(0), square(0), square(0)]).hist, [null, 0, 1.0, 1.0, 1.0, 1.5], "c283 6: a mean of 0 where the own square has no value is no value");
}

// ---------------------------------------------------------------- 3: the reading never falls with rarity
{
  const falls = [];
  let seed = 283;
  const next = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  for (let k = 0; k < 500; k++) {
    const made = Array.from({ length: 9 }, () => {
      if (next(5) === 0) return square(null);
      return Object.fromEntries(g.layers.map((name) => { let d = 0; return [name, g.rps.map(() => (d += next(3) === 0 ? next(12) : 0) / 10)]; }));
    });
    const out = coastReading(made);
    for (const name of g.layers) if (out[name].some((d, i) => i > 0 && (d ?? 0) < (out[name][i - 1] ?? 0))) falls.push(`${k} ${name}`);
  }
  eq(falls.slice(0, 3), [], "c283 3: no made-up reading falls from one return period to the next rarer one");
}

// ---------------------------------------------------------------- 4: the squares are picked once on a pathway
{
  const dry = square(0), from2050 = { hist: 0, "45_2030": 0, "85_2030": 0 };
  // own wet today (0.4) with one wet neighbour (1.0); a second neighbour is wet from 2050 only and is never read
  const late = square(3.0, from2050);
  const fixed = coastReading([late, dry, dry, square(1.0), square(0.4), dry, dry, dry, dry]);
  eq(g.layers.map((name) => fixed[name][I100]), g.layers.map(() => 0.7), "c283 4: a neighbour that turns wet in 2050 is not added to squares picked today");
  // own dry until 2050 on RCP8.5 only, and never wet on RCP4.5; its neighbour is wet throughout
  const turns = square(0, { "85_2050": 0.2, "85_2080": 0.6 }), beside = square(1.0, { "85_2080": 1.4 });
  const on = coastReading([late, dry, dry, beside, turns, dry, dry, dry, dry]);
  eq([on.hist[I100], on["85_2030"][I100]], [0, 0], "c283 4: before the own square is wet the reading is its own, today and in 2030");
  eq(on["85_2050"][I100], 1.4, "c283 4: the squares are picked on the first wet map: (0.2 + 3.0 + 1.0) / 3 in 2050");
  eq(on["85_2080"][I100], 1.7, "c283 4: and kept in 2080: (0.6 + 3.0 + 1.4) / 3");
  eq([on["45_2030"][I100], on["45_2050"][I100], on["45_2080"][I100]], [0, 0, 0], "c283 4: the other pathway picks for itself");
  const both = coastReading([late, dry, dry, beside, square(0.4, { "85_2050": 0.6 }), dry, dry, dry, dry]);
  eq([both.hist[I100], both["45_2030"][I100], both["85_2030"][I100]], [0.7, 0.7, 0.7], "c283 4: today's squares serve both pathways");
}

// ---------------------------------------------------------------- 8: the words for a coast, and the river's as they were
{
  const { readFileSync } = await import("node:fs");
  const { hazardMapDraw } = await import("../../src/maprender.js");
  const { METHOD } = await import("../../src/screen.js");
  const { HAZARDS } = await import("../../src/hazards.js");
  const { RIVER_MAP } = await import("../../src/river.js");
  const DRY = "No flood depth is read at this asset in this view", NONE = "This asset's square is sea or has no data in this view";
  const DRAWN = "The asset's square is drawn at the depth the score read. ", READ = "a depth read from the asset's square and those touching it";

  // the maps of the PDF and the ZIP: every square of a made-up window holds 2.0 m, and the reading at the point is `depth`
  const drawn = async (depth, hazard, view) => {
    const size = g.layers.length * N * N, curves = every(Array(g.rps.length).fill(depth));
    const made = {
      env: {},
      async floodWindow(lat, lon, half) { return { ...floodWindowGeometry(lat, lon, half), layers: g.layers.slice(), river: new Uint8Array(size).fill(20), coastal: new Uint8Array(size).fill(20) }; },
      async floodPoint() { return { r: curves, c: curves }; },
    };
    const at = [10.0042, 20.0042], win = { ...(await floodWindowReply(made, ...at, { jrc: false })), missing: [] };
    const [caption, own] = hazardMapDraw(win, { coast: [], border: [], drawn: true }, { lat: at[0], lon: at[1], hazard, view, name: "Made-up site", riverMap: RIVER_MAP.aqueduct1km }).note;
    return { caption, own };
  };
  for (const [hazard, view] of [["coastal_flood", "today"], ["sea_level_rise", "ssp585_2050"]]) {
    const wet = await drawn(0.7, hazard, view), dry = await drawn(0, hazard, view), none = await drawn(null, hazard, view);
    ok(wet.own.startsWith("Depth read at this asset: ") && wet.own.includes("0.7 m"), `c283 8: the ${hazard} map gives the depth read, not the square's own 2 m: ${wet.own}`);
    eq([dry.own, none.own, wet.caption.includes(DRAWN)], [DRY, NONE, true], `c283 8: the ${hazard} map's lines for no depth and no data, and its caption`);
    eq(wet.caption.includes(READ), hazard === "coastal_flood", `c283 8: the ${hazard} map's caption on how the score reads a depth`);
  }
  const river = await drawn(0.7, "river_flood", "today");
  ok(river.own.startsWith("This asset's square: ") && river.caption.includes("The score uses the square the asset is in and the squares within about 1 km. ") && !river.caption.includes(DRAWN), `c283 8: the river map's words are as they were: ${river.own}`);

  // the card: its own functions, cut from the source, on a made-up one-square reply
  const src = readFileSync(new URL("../../src/app.html", import.meta.url), "utf8");
  const fnSrc = (name) => (src.match(new RegExp(`^  function ${name}\\([^]*?^  \\}$`, "m")) || [""])[0];
  const card = (layer) => new Function("lay", "layKind", "layFam", "viewLayer", "floodSquareTip", "waterWords", "link", "floodJumps",
    `${fnSrc("ownLine")}\n${fnSrc("captionHtml")}\nreturn { ownLine, captionHtml };`)(
    { id: layer }, () => (layer === "sea_level_rise" ? "sea" : "flood"), () => (layer === "river_flood" ? "river" : "coastal"),
    () => "hist", (r, v) => `${v / 10} m`, () => "", (url, text) => text, () => false);
  const reply = (v) => ({ n: 1, layers: ["hist"], river: [v], coastal: [v] });
  const lines = (layer) => [7, 0, 255].flatMap((v) => [card(layer).ownLine(reply(v), "ssp585_2050"), card(layer).ownLine(reply(v), "ssp585_2050", "On the right, this asset's square")]);
  const coastLines = ["Depth read at this asset: 0.7 m", "On the right, depth read at this asset: 0.7 m", DRY, `On the right, no${DRY.slice(2)}`, NONE, `On the right, this${NONE.slice(4)}`];
  eq([lines("coastal_flood"), lines("sea_level_rise")], [coastLines, coastLines], "c283 8: the card's lines on a coast, both sides of Compare");
  eq(lines("river_flood").slice(0, 4), ["This asset's square: 0.7 m", "On the right, this asset's square: 0.7 m", "This asset's square is dry in this view", "On the right, this asset's square is dry in this view"], "c283 8: the card's river lines are as they were");
  const caption = (layer) => card(layer).captionHtml(reply(7)).replaceAll("’", "'");
  eq(["coastal_flood", "sea_level_rise", "river_flood"].map((l) => [caption(l).includes(READ), caption(l).includes(DRAWN)]), [[true, true], [false, true], [false, false]], "c283 8: the card's captions");

  // the measure, the limit and the README
  const measure = (id) => HAZARDS.find((z) => z.id === id).measure;
  eq([measure("coastal_flood").endsWith(", read from the asset's square and those touching it"), measure("river_flood").includes("touching")], [true, false], "c283 8: the coastal measure says how the depth is read, the river's is as it was");
  ok(METHOD.limits[4].includes("Where the asset's square is wet in the 1-in-100-year map, the depth read at the asset is the mean of the wet squares among it and the eight touching it."), "c283 8: the coastal limit says how the depth is read");
  ok(readFileSync(new URL("../../README.md", import.meta.url), "utf8").includes("(about 1 km grid), read from the asset's square and those touching it"), "c283 8: README's coastal row");
  ok(readFileSync(new URL("../../src/zipexport.js", import.meta.url), "utf8").includes("the asset's own square (on coastal flood and sea level maps, the depth the score read, which can differ from that square's value)"), "c283 8: the ZIP's README says what own_square holds on a coast");
}

// ---------------------------------------------------------------- 7: the map follows floodPoint, not the raw square
{
  // a made-up reader: every square of the window is dry, and the reading at the point is 1.2 m, with no value in one layer
  const size = g.layers.length * N * N, gap = g.layers[1];
  const curves = Object.fromEntries(g.layers.map((name) => [name, Array(g.rps.length).fill(name === gap ? null : 1.2)]));
  const made = {
    env: {},
    async floodWindow(lat, lon, half) { return { ...floodWindowGeometry(lat, lon, half), layers: g.layers.slice(), river: new Uint8Array(size), coastal: new Uint8Array(size) }; },
    async floodPoint() { return { r: curves, c: curves }; },
  };
  const win = await floodWindowReply(made, 10.0042, 20.0042);
  eq(g.layers.map((_, li) => win.coastal[li * N * N + OWN]), g.layers.map((name) => (name === gap ? 255 : 12)), "c283 7: the middle coastal byte is the depth floodPoint gives, 255 for no value");
  eq([win.coastal.filter((v, k) => v !== 0 && k % (N * N) !== OWN).length, win.river.filter((v) => v !== 0).length], [0, 0], "c283 7: no other coastal byte and no river byte changes");
}

// ---------------------------------------------------------------- 5: which squares floodPoint reads
// A made-up point a quarter of a square below its square's north edge and three quarters east of its west edge.
const pointIn = (r, c) => [g.lat0 - (r + 0.25) * g.res, g.lon0 + (c + 0.75) * g.res];
const asked = async (lat, lon, depthAt = () => 0.1) => {
  const r = new Reader(env), got = { r: [], c: [] };
  r.floodAt = async (fam, row, col) => { got[fam].push([row, col]); return square(fam === "c" ? depthAt(row, col) : 5.0); };   // no tile is read
  const reading = await r.floodPoint(lat, lon);
  return { got, coast: reading.c.hist[I100], river: reading.r.hist[I100] };
};
const block = (rows, cols) => rows.flatMap((row) => cols.map((col) => [row, col]));
{
  const mid = await asked(...pointIn(1000, 2000), (row, col) => (row === 1000 && col === 2000 ? 1.0 : 0.1));
  eq(mid.got, { r: [[1000, 2000]], c: block([999, 1000, 1001], [1999, 2000, 2001]) }, "c283 5: the nine coastal squares, row by row from the north-west, and the river's own square");
  eq([mid.coast, mid.river], [0.2, 5.0], "c283 5: the coast reads the mean of the nine (1.8 / 9), the river its own square");
  // one column across the line is 1.0 m and the rest 0.1 m: (6 x 0.1 + 3 x 1.0) / 9 = 0.4
  const east = await asked(...pointIn(1000, g.cols - 1), (row, col) => (col === 0 ? 1.0 : 0.1));
  eq([east.got.c, east.coast], [block([999, 1000, 1001], [g.cols - 2, g.cols - 1, 0]), 0.4], "c283 5: across 180 degrees the columns wrap");
  const west = await asked(...pointIn(1000, 0), (row, col) => (col === g.cols - 1 ? 1.0 : 0.1));
  eq([west.got.c, west.coast], [block([999, 1000, 1001], [g.cols - 1, 0, 1]), 0.4], "c283 5: and wrap the other way");
  // the own row 0.2 m and the row beside it 0.8 m, six squares: 0.5
  const top = await asked(...pointIn(0, 2000), (row) => (row === 0 ? 0.2 : 0.8));
  eq([top.got.c, top.coast], [block([0, 1], [1999, 2000, 2001]), 0.5], "c283 5: in the top row no row past the pole is asked for");
  const bottom = await asked(...pointIn(g.rows - 1, 2000), (row) => (row === g.rows - 1 ? 0.2 : 0.8));
  eq([bottom.got.c, bottom.coast], [block([g.rows - 2, g.rows - 1], [1999, 2000, 2001]), 0.5], "c283 5: nor in the bottom row");
}
