// Which river flood map a point reads, and how a 90 m depth is read (c011, c053). The score (screen.js) and the squares of
// the card and the PDFs (window.js) both decide here, so a square and a score never come from different maps. Pure: the
// caller reads the tiles. The rules are docs/METHODOLOGY.md, "River flood at 90 m".
import { FLOOD_RPS, JRC_RPS, jrcDepthAt, jrcRiverDepths } from "./impacts.js";
import { FLOOD_DEPTH_BANDS_M } from "./hazards.js";
import { GRIDS } from "./grids.js";

// The score's window: the cells within 11 rows and columns of the asset's cell (23 x 23, 1.019 km north to south), the same
// "within about 1 km" as the score's band 2 (rule 5).
export const JRC_WINDOW = 11;
export const RIVER_MAP = { jrc90: "JRC 90 m", aqueduct1km: "Aqueduct 1 km" };   // as region.river_map and the flood window say it
const I100 = FLOOD_RPS.indexOf(100);

// The one test of whether a cell's depths are used: a cell with no flag. The ring, the squares and rule 4's neighbours ask it.
export const cellUsed = (x) => x.f === 0;

// The one reading of a cell's depth (m) at return period rho, from its seven depth bytes (tenths of a metre at JRC_RPS).
export const cellDepth = (x, rho) => jrcDepthAt(rho, x.d.map((b) => b / 10));

// A depth (m) as a byte of the 90 m window: tenths of a metre, 1 to 254 (0 is dry). The byte is held on the score's side of
// each band cut, so a square's colour is the score's band: 0.47 m is byte 4 (band 3), not 5.
export function depthByte(d) {
  if (!(d > 0)) return 0;
  let b = Math.min(254, Math.max(1, Math.round(10 * d)));
  for (const cut of [FLOOD_DEPTH_BANDS_M[4], FLOOD_DEPTH_BANDS_M[5]]) if (d < cut && b >= 10 * cut) b = 10 * cut - 1;
  return b;
}

// A depth that rises this much or more from the 10-year to the 100-year flood is not relied on (c219), in the tile's
// decimetres: 6.0 m. The rule and the figure are AFC's own; neither is published anywhere. It does not show that such a
// depth is wrong: it may be real.
export const JRC_JUMP_DM = 60;
const J100 = JRC_RPS.indexOf(100);
// d: a cell's seven depth bytes at JRC_RPS. The rise is taken after rule 1 (the running maximum): from the 10-year byte to
// the largest byte up to the 100-year one. Apart from cellUsed: a caught cell stays in the ring and counts as mapped.
export const depthJump = (d) => Math.max(...d.slice(0, J100 + 1)) - d[0] >= JRC_JUMP_DM;

// The deepest of the cells at return period i or any shorter one: rule 1 on the deepest curve (c220).
const deepest = (cells, i) => Math.max(...cells.flatMap((x) => x.d.slice(0, i + 1)));

// Which 90 m curve an asset gets, from its window (Reader.jrcCells) and Aqueduct's 1980 100-year depth at the asset.
// { J, clear }: J is the asset's depths in metres at JRC_RPS and clear the window's cells that are used; or { reason }:
// why the asset keeps Aqueduct's map. An asset on water whose depths are lower because a caught neighbour is left out
// also gets left: true (c220).
export function jrcPick(win, hist100) {
  const own = win.cells.find((x) => x.dr === 0 && x.dc === 0);
  if (!own) return { reason: "outside" };
  const clear = win.cells.filter(cellUsed);
  let J, left = false;
  if (own.f & 6) {                                   // permanent water or not modelled (an address on the river): the deepest clear neighbour
    const near = clear.filter((x) => Math.abs(x.dr) <= 1 && Math.abs(x.dc) <= 1);
    if (!near.length) return { reason: own.f & 2 ? "water" : "no_data" };
    const kept = near.filter((x) => !depthJump(x.d));   // a neighbour with a steep rise is left out (c219)
    // One was left out and none of the others is wet: the asset would read dry with no word about the deep water beside it.
    if (kept.length < near.length && !kept.some((x) => x.d.some((b) => b > 0))) return { reason: "depth_jump" };
    J = JRC_RPS.map((_, i) => Math.max(...kept.map((x) => x.d[i])) / 10);
    left = kept.length < near.length && JRC_RPS.some((_, i) => deepest(near, i) > deepest(kept, i));
  } else {
    if (own.f & 1) return { reason: "spurious" };    // a spurious depth area (a channel under 3,000 km2 with depths over 10 m, and 2 km round it)
    if (depthJump(own.d)) return { reason: "depth_jump" };
    J = own.d.map((b) => b / 10);
  }
  // JRC maps rivers over 500 km2 only: no water of any kind and no flood in the window, where Aqueduct is wet, means the maps
  // disagree about whether there is a river. A flagged cell (a modelled channel, lake or the sea) counts as mapped.
  // Wet at any return period counts as flood: a cell wet at 100 years but no data at 500 is not dry (rule 1 takes the running maximum).
  if (!win.cells.some((x) => x.f & 3) && clear.every((x) => x.d.every((b) => b === 0)) && hist100 > 0) return { reason: "not_mapped" };
  return { J, clear, ...(left && { left }) };
}

// The reading of one point. f: its Aqueduct depths (Reader.floodPoint). binding: the FLOOD_JRC binding is there. covered:
// the point lies in a source tile's box. win: the cells within JRC_WINDOW (Reader.jrcCells), null if the read failed.
// f is not changed. Gives { map: "aqueduct1km", reason }, or { map: "jrc90", flat, clear, layers }: layers[name] is
// { depths, rho100, d200 } for each Aqueduct layer (the asset's depths at FLOOD_RPS, the return period read at 100 years
// and the asset's 200-year depth, c085), clear the window's used cells, and flat says that Aqueduct maps no river flood
// here, so every future equals today.
// left (jrcPick's) is there only where it is true.
export function riverReading(f, binding, covered, win) {
  if (!binding) return { map: "aqueduct1km", reason: "no_tiles" };
  if (!covered) return { map: "aqueduct1km", reason: "outside" };
  if (!win) return { map: "aqueduct1km", reason: "unavailable" };
  const hist = (f.r.hist || []).map((x) => (x == null ? 0 : x));
  const pick = jrcPick(win, hist[I100] || 0);
  if (pick.reason) return { map: "aqueduct1km", reason: pick.reason };
  const layers = {};
  for (const layer of GRIDS.flood.layers) {
    const { depths, rho, d200 } = jrcRiverDepths(pick.J, hist, f.r[layer] || []);
    layers[layer] = { depths, rho100: rho[I100], d200 };
  }
  return { map: "jrc90", flat: !hist.some((x) => x > 0), clear: pick.clear, layers, ...(pick.left && { left: true }) };
}

// The sentences that say which map was read: the score's notes and the flood window use the same words.
const MAP_REASON = {
  outside: "this point is outside the 90 m map",
  water: "the 90 m map shows permanent water here",
  no_data: "the 90 m map has no data here",
  spurious: "the 90 m map flags this area as a possible modelling artefact",
  depth_jump: "the 90 m map reads deep water here or next to it, with a depth that rises steeply between the 1-in-10-year and the 1-in-100-year flood; AFC does not rely on it, but it may be real, so check the national or local flood map",
  not_mapped: "the 90 m map shows no river here, where the 1 km map does",
  unavailable: "the 90 m tiles could not be read",
};
export const NO_CHANGE_NOTE = "River flood: no 1 km change available here; today's 90 m depths are shown for every future";
// The note on a future river view that reads lower than Today (c039): Today's river map and the future ones are different
// model runs. screen.js's noteBelowToday writes it. It does not open with "River flood:", which begins the notes on the map
// read, and report.js's borrowedNote tells it apart as a whole.
export const BELOW_TODAY_NOTE = "River flooding: lower than Today in depth, score or damage, but the two come from different model runs, so the fall is not to be read as less risk from the climate";
// Why the 1 km map is used, or null where there is nothing to say (no binding).
export const mapNote = (reason) => (MAP_REASON[reason] ? `River flood: the 1 km Aqueduct map is used here (${MAP_REASON[reason]})` : null);

// The note on the river score of an asset on water whose depths are lower because a caught neighbour is left out (c220).
// The opening words are fixed: jumpLine and report.js's borrowedNote tell the note by them.
export const LEFT_OPENING = "River flood: deep water in the 90 m map next to this asset is left out";
export const LEFT_NOTE = `${LEFT_OPENING}, which lowers the depths read for it (the depth there rises steeply between the 1-in-10-year and the 1-in-100-year flood; AFC does not rely on it, but it may be real, so check the national or local flood map)`;

// The line about the caught depths of a whole list, for the outputs that print no map note: the text report, the short
// summary and the portfolio PDF (c220). assets: buildResult(...).full.assets. An asset kept on the 1 km map says so in its
// region; one with a neighbour left out says so in its river score's Today notes.
const jumpGroups = (assets) => ({
  kept: assets.filter((a) => a.region?.river_map_reason === "depth_jump"),
  left: assets.filter((a) => a.scores?.river_flood?.today?.notes?.some((n) => n.startsWith(LEFT_OPENING))),
});
export function jumpCount(assets) {
  const { kept, left } = jumpGroups(assets);
  return kept.length + left.length;
}
// AFC's own choices, to keep the line short: five names of each kind, and a name over 60 characters cut to 57 and "...".
// screen.js's orderLine names its assets the same way (c178).
const JUMP_NAMES = 5, JUMP_NAME_MAX = 60;
export const jumpNames = (group) => group.slice(0, JUMP_NAMES).map((a) => {
  const name = String(a.name);
  return name.length > JUMP_NAME_MAX ? `${name.slice(0, JUMP_NAME_MAX - 3)}...` : name;
}).join("; ") + (group.length > JUMP_NAMES ? `; and ${group.length - JUMP_NAMES} more` : "");
// "" where no asset has either.
export function jumpLine(assets) {
  const { kept, left } = jumpGroups(assets), n = kept.length + left.length;
  if (!n) return "";
  return [
    `River flood: for ${n} asset${n === 1 ? "" : "s"} the 90 m map reads deep water, at the asset or next to it, that AFC does not rely on, because the depth rises steeply between the 1-in-10-year and the 1-in-100-year flood. It may be real, so check the national or local flood map.`,
    kept.length ? `The 1 km map is used instead at: ${jumpNames(kept)}.` : "",
    left.length ? `The deep water next to the asset is left out, which lowers the depths read, at: ${jumpNames(left)}.` : "",
    kept.length > JUMP_NAMES || left.length > JUMP_NAMES ? "The Notes columns of the Excel and CSV downloads show every one." : "",
  ].filter(Boolean).join(" ");
}
