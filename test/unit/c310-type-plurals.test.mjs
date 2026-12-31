// c310: "storages" reads as "storage", and "BESSs" and "BESSes" as "BESS", in every rule, so a plural gets the class its
// singular gets; "utility" straight before "room" is not an industrial word; "livestock production" is agricultural; and
// "hospitalities" and "residential cares" read as their singulars do. Each row: type text, class key on main before the
// change, class key after it. The "main" column was run on main's patterns before they were changed (the item's build notes).
import { readFileSync } from "node:fs";
import { assetClass, floodImpact } from "../../src/impacts.js";
import { SAMPLE_ASSETS } from "../../src/demo.js";
import { ok, eq } from "./check.mjs";

const rows = (main, after, texts) => texts.map((t) => [t, main, after]);
const NONE = "assumed_office";   // shown as "Office (assumed: type not recognised)"
const changed = [
  // Storage plurals
  ...rows(NONE, "industrial", ["Battery storages", "Battery-storages", "Energy storages", "Electricity storages",
    "Pumped storages", "Pumped hydro storages", "Hydro storages", "Solar storages", "Wind storages", "PV storages",
    "Photovoltaic storages", "Renewable storages", "Grid-scale battery storages", "Battery energy storages",
    "Solar and storages", "Solar with storages", "Solar panels with storages", "Renewables and storages",
    "Solar with battery storages", "School and battery storages"]),
  ...rows("office", "industrial", ["Battery storages and office", "Energy storages company office",
    "Office tower and battery storages", "Bank and battery storages"]),
  ...rows("retail", "industrial", ["Battery storages shop"]),
  ...rows("hospital", "industrial", ["Hospital wing and battery storages"]),
  ...rows("healthcare", "industrial", ["Clinic wing and battery storages"]),
  ...rows("agricultural", "industrial", ["Battery storages farm"]),
  // BESS plurals
  ...rows("office", "industrial", ["Office tower and BESSs", "BESSs and office", "Bank and BESSes"]),
  ...rows("hospital", "industrial", ["Hospital wing and BESSs"]),
  ...rows("agricultural", "industrial", ["Farmland BESSs"]),
  ...rows("industrial", NONE, ["Site with BESSs", "School with BESSs"]),
  ...rows("industrial", "agricultural", ["Wineries and BESSs", "Wineries with BESSs"]),
  ...rows("industrial", "office", ["HQs and BESSs"]),
  // "Utility room"
  ...rows("industrial", "office", ["Office with utility room", "Office with utility rooms", "Office with utility-room"]),
  ...rows("industrial", "retail", ["Shop with utility room"]),
  ...rows("industrial", "hospital", ["Hospital with utility room"]),
  ...rows("industrial", "healthcare", ["Clinic with utility room"]),
  ...rows("industrial", "agricultural", ["Farm with utility room"]),
  ...rows("industrial", NONE, ["Utility room", "Studio with utility room"]),
  // One production name and two made plurals
  ...rows(NONE, "agricultural", ["Livestock production", "Livestock-production"]),
  ...rows("hospital", "hotel", ["Hospitalities"]),
  ...rows("residential", "care_home", ["Residential cares"]),
];
const kept = [
  ...rows("industrial", "industrial", ["Battery storage", "Power storages", "Solar farm with storages",
    "Renewable energies storages", "BESS", "BESSs", "BESSes", "Solar with BESSs", "Solar with BESSes", "School and BESSs",
    "Utility office", "Utility plant room", "Factory with utility room", "Wineries and factories", "Winery and factory",
    "Wineries and renewable energies", "Factories and HQs"]),
  ...rows("agricultural", "agricultural", ["Farm and battery storages", "Winery and battery storages", "Winery and BESSs",
    "Winery and factories", "Winery and renewable energies", "AgriPV storages", "Livestock farm"]),
  ...rows("office", "office", ["Office with battery storages", "Office and battery storages", "Office with BESSs",
    "Office complexes and BESSs"]),
  ...rows("retail", "retail", ["Supermarket with battery storages", "Supermarket and battery storages"]),
  ...rows("hospital", "hospital", ["Hospital and battery storages"]),
  ...rows("healthcare", "healthcare", ["Clinic and BESSs", "Health care and pharmaceuticals"]),
  ...rows("warehouse", "warehouse", ["Storages", "Cold storages", "Gas storages", "Battery storages warehouse",
    "Solar farm with large-scale storages", "Solar PVs and storages"]),
  ...rows("residential", "residential", ["Home battery storages", "House with utility room"]),
  ...rows("care_home", "care_home", ["Residential care"]),
  ...rows("hotel", "hotel", ["Hotel with battery storages", "Hospitality"]),
  ...rows(NONE, NONE, ["Site with battery storages", "Site with BESS", "Livestock", "Livestock feed production",
    "Electricity distributions"]),
];
const table = [...changed, ...kept];
eq([changed.length, kept.length], [51, 49], "c310 type table: the counts");
eq(table.map(([, main, after]) => main !== after), [...changed.map(() => true), ...kept.map(() => false)],
  "c310 type table: the change rows change class and the kept rows do not");
eq(table.filter(([t, , after]) => assetClass(t).key !== after).map(([t, , after]) => [t, assetClass(t).key, after]), [],
  "c310: each type text gives its class");

// ---- the rule itself: in every frame, the plural gives the class its singular gives
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const words = ["battery", "batteries", "energy", "energies", "electricity", "power", "pumped", "hydro", "solar", "wind", "PV",
  "photovoltaic", "renewable", "agriPV", "agrivoltaic", "cold", "gas"];
const pairs = [];
for (const w of words) {
  for (const f of [(s) => `${cap(w)} ${s}`, (s) => `Site with ${w} ${s}`, (s) => `Office and ${w} ${s}`,
    (s) => `Office tower and ${w} ${s}`, (s) => `${cap(w)} and ${s}`]) {
    pairs.push([f("storage"), f("storages")]);
  }
}
for (const f of [(x) => x, (x) => `Site with ${x}`, (x) => `Office and ${x}`, (x) => `Office tower and ${x}`,
  (x) => `Winery and ${x}`, (x) => `Solar with ${x}`]) {
  pairs.push([f("BESS"), f("BESSs")], [f("BESS"), f("BESSes")]);
}
eq(pairs.length, 97, "c310: 17 words in 5 frames, and 2 plurals of BESS in 6 frames");
eq(pairs.filter(([one, many]) => assetClass(one).key !== assetClass(many).key)
  .map(([one, many]) => [many, assetClass(many).key, assetClass(one).key]), [], "c310: a plural gets its singular's class");

// ---- the order of the second list: two plurals give what two singulars give
for (const [many, one, key] of [["Wineries and factories", "Winery and factory", "industrial"],
  ["Wineries and renewable energies", "Winery and renewable energy", "industrial"],
  ["Factories and HQs", "Factory and HQ", "industrial"], ["Wineries and BESSs", "Winery and BESS", "agricultural"],
  ["HQs and BESSs", "HQ and BESS", "office"]]) {
  eq([assetClass(many).key, assetClass(one).key], [key, key], `c310: "${many}" reads as "${one}" does`);
}

// ---- labels
const UNKNOWN = "Office (assumed: type not recognised)";
eq(["Battery storages", "Site with BESSs", "Utility room", "Livestock"].map((t) => assetClass(t).label),
  ["Industrial", UNKNOWN, UNKNOWN, UNKNOWN], "c310: labels");

// ---- the spec's worked example (Phoenix, river flood today). "Office", "Industrial" and "Hospital" stand for the classes
// main gave or the classes now read.
const phoenix = (type) => floodImpact([0, 0, 0, 0, 0.2, 1.4], { cls: assetClass(type), region: "NA", protection: 500 });
for (const [type, ead, days] of [["Office", 0.00051718, 1.0564], ["Battery storages", 0.00070685, 0.3648],
  ["Industrial", 0.00070685, 0.3648], ["Office with utility room", 0.00051718, 1.0564], ["Hospital", 0.00051718, 1.4592],
  ["Hospital with utility room", 0.00051718, 1.4592]]) {
  const got = phoenix(type);
  ok(Math.abs(got.ead - ead) < 1e-8 && Math.abs(got.downtime_days - days) < 1e-6,
    `c310 worked example, ${type}: damage ${ead} and ${days} days, got ${got.ead} and ${got.downtime_days}`);
}

// ---- no demo asset and no row of the sample portfolio changes class
const csv = readFileSync(new URL("../../samples/sample-portfolio.csv", import.meta.url), "utf8").trim().split(/\r?\n/);
const column = csv[0].split(",").indexOf("type");
const sampleClasses = ["office", "warehouse", "data_centre", "industrial", "warehouse", "office", "industrial", "office",
  "office", "office", "agricultural", "warehouse"];
eq([SAMPLE_ASSETS.map((a) => assetClass(a.type).key), csv.slice(1).map((l) => assetClass(l.split(",")[column]).key)],
  [sampleClasses, sampleClasses], "c310: the demo and sample assets, P01 to P12, keep their classes");
