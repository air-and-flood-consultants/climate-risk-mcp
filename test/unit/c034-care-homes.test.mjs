// c034: care and nursing homes take their own class, Hazus RES6 (nursing home): the RES5/RES6 flood restoration months
// [14, 18.5, 25, 18] and recapture 0.6, with the residential damage curve, wind multipliers and no heat setting. Before, "Care
// home", "Nursing home" and "Residential care" matched the residential class through "home" or "resid" and took RES3 months
// [12.5, 16, 18, 18] and no recapture. These are rules and worked values from the spec, not a stored hash of an output.
//
// Why a table of type texts: the new pattern may take a text only from the residential class (the spec proves it by hand), so
// every text that moves, and every nearby text that must not, is pinned here.
import { assetClass, floodDowntimeDays, floodImpact, CLASS_LIST } from "../../src/impacts.js";
import { riskOf } from "../../src/screen.js";
import { HORIZONS } from "../../src/config.js";
import { ok, eq } from "./check.mjs";

const near = (a, b, tol, msg) => ok(Math.abs(a - b) < tol, `${msg}: got ${a}, want ${b}`);

// 1. Type texts: [text, class key]. The first 12 move from residential to care_home; the rest keep the class they have on main.
const typeTable = [
  ["Care home", "care_home"], ["Care homes", "care_home"], ["CARE HOME", "care_home"], ["Nursing home", "care_home"],
  ["Nursing homes", "care_home"], ["Nursing-home", "care_home"], ["Hospital care home", "care_home"],
  ["Residential care home", "care_home"], ["Residential care", "care_home"], ["Residential care facility", "care_home"],
  // "Child care home" and "Foster care home" are residential on main and move too; "Childcare home" (one word) does not
  ["Child care home", "care_home"], ["Foster care home", "care_home"],
  ["Childcare home", "residential"],
  ["Home", "residential"], ["Homes", "residential"], ["Retirement home", "residential"], ["Retirement homes", "residential"],
  ["Old people's home", "residential"], ["Senior housing", "residential"], ["Sheltered housing", "residential"],
  ["Home care office", "residential"], ["Residential", "residential"], ["Residence", "residential"], ["Block of flats", "residential"],
  ["Care homeless shelter", "healthcare"],
  ["Hospital", "hospital"], ["Hospital nursing facility", "hospital"],
  ["Port Talbot nursing facility", "industrial"],
  ["Clinic", "healthcare"], ["Health centre", "healthcare"], ["Medical centre", "healthcare"], ["Healthcare", "healthcare"],
  ["Medical centre and nursing facility", "healthcare"],
  ["Assisted living office", "office"],
  ["Assisted living", "assumed_office"], ["Assisted living facility", "assumed_office"], ["Skilled nursing facility", "assumed_office"],
  ["Nursing facility", "assumed_office"], ["Aged care facility", "assumed_office"],
  ["Carehome", "assumed_office"], ["Nursinghome", "assumed_office"],
  ["Hospice", "assumed_office"], ["Memory care", "assumed_office"], ["Elderly care", "assumed_office"], ["Aged care", "assumed_office"],
  ["Day care centre", "assumed_office"], ["Care centre", "assumed_office"], ["Nursing school", "assumed_office"],
  ["Hospitality suite", "hotel"],
];
eq(typeTable.map(([t]) => assetClass(t).key), typeTable.map(([, k]) => k), "care and nursing home type pattern (c034)");

// 2. The class's own fields
const care = assetClass("Care home"), flats = assetClass("Block of flats");
const fields = (c) => ["key", "label", "occ", "hazus", "months", "recapture", "wind", "heat"].map((f) => c[f]);
eq(fields(care), ["care_home", "Care and nursing home", "res", "RES6", [14, 18.5, 25, 18], 0.6, [0, 0, 0.5, 1, 1], null],
  "care and nursing home class: Hazus RES6 months and recapture (c034)");

// 3. Damage curve, wind multipliers and heat are residential's, so damage and wind days cannot drift apart unnoticed
eq([care.occ, care.wind, care.heat], [flats.occ, flats.wind, flats.heat], "care home keeps residential's damage curve, wind multipliers and heat (c034)");

// 4. Flood downtime per event, days: min(24, months) x 30.4 x ramp; the total-loss case takes at least months[3]
near(floodDowntimeDays(0.3, care, 0.05), 212.8, 1e-9, "care home at 0.3 m: 14 months x ramp of 0.5");
near(floodDowntimeDays(1.0, care, 0.24), 425.6, 1e-9, "care home 0 to 1.2 m: 14 months");
near(floodDowntimeDays(2.0, care, 0.3), 562.4, 1e-9, "care home 1.2 to 2.4 m: 18.5 months");
near(floodDowntimeDays(1.5, care, 0.5052), 562.4, 1e-9, "care home at 1.5 m, total loss: max(18.5, 18) = 18.5 months");
near(floodDowntimeDays(1.5, flats, 0.5052), 547.2, 1e-9, "residential at the same depth and damage: max(16, 18) = 18 months");
near(floodDowntimeDays(3.0, care, 0.45), 729.6, 1e-9, "care home 2.4 to 3.7 m: 25 months, capped at 24");
near(floodDowntimeDays(4.0, care, 0.55), 729.6, 1e-9, "care home total loss: 25 months, capped at 24");

// 5. The worked example: North America, the six depths of the other worked examples, no protection
const depths = [0.3, 0.6, 0.9, 1.2, 1.8, 2.6];
const fc = floodImpact(depths, { cls: care, region: "NA" }), fr = floodImpact(depths, { cls: flats, region: "NA" });
near(fc.downtime_days, 191.3756, 1e-6, "care home worked example: flood downtime days a year");
near(fc.ead, 0.13532892, 1e-9, "care home worked example: expected annual damage");
eq(fc.ead, fr.ead, "care home and residential worked examples have the same flood damage");
near(fr.downtime_days, 169.2824, 1e-6, "residential worked example: flood downtime days a year, as on main");

// 6. Operations lost and annual loss: flood only, every horizon, as test/unit.mjs builds it; P05's value and revenue
const flooded = (cls, downtime_days) => {
  const scores = { river_flood: {} };
  for (const h of HORIZONS) scores.river_flood[h.id] = { impact: { ead: 0.13532892, downtime_days } };
  return riskOf({ value: 18000000, revenue: 1100000, ctx: { cls }, scores }).per.today;
};
const rc = flooded(care, fc.downtime_days), rr = flooded(flats, fr.downtime_days);
near(rc.ops_loss_pct, 20.9726685, 1e-6, "care home: flood operations lost, 191.3756 x 0.4 / 365");
near(rr.ops_loss_pct, 46.3787397, 1e-6, "residential: flood operations lost, 169.2824 / 365, as on main");
near(rc.annual_loss, 2666619.913, 1e-3, "care home: annual loss");
near(rr.annual_loss, 2946086.697, 1e-3, "residential: annual loss, as on main");
eq(rc.eal, rr.eal, "damage does not depend on the class's months or recapture");

// 7. The class list the exports' methods table is built from: the new row sits just before residential
const row = CLASS_LIST.find((c) => c.key === "care_home");
eq(row, { key: "care_home", label: "Care and nursing home", hazus: "RES6", occ: "res", recapture: 0.6 }, "CLASS_LIST holds the care and nursing home (c034)");
eq(CLASS_LIST.map((c) => c.key).slice(CLASS_LIST.indexOf(row) + 1, CLASS_LIST.indexOf(row) + 2), ["residential"], "the care and nursing home comes just before residential (c034)");

// 8. The healthcare row is unchanged: a text that runs "home" into a longer word still reaches its "care home"
eq(assetClass("Care homeless shelter").key, "healthcare", "care homeless shelter stays healthcare (c034)");
