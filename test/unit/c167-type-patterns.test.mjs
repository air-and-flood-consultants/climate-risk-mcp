// c167: "storage" and "distribution" are no longer warehouse words when they name power plant, a few industrial words are
// added, and the solar, wind and agri-PV texts that c143 left are settled. Each row: type text, class key on main before the
// change, class key after it. The "main" column was run on main's patterns before they were changed (the item's build notes
// hold the output).
import { readFileSync } from "node:fs";
import { assetClass, floodImpact } from "../../src/impacts.js";
import { SAMPLE_ASSETS } from "../../src/demo.js";
import { ok, eq } from "./check.mjs";

const rows = (main, after, texts) => texts.map((t) => [t, main, after]);
// "assumed_office" is shown as "Office (assumed: type not recognised)".
const changed = [
  ...rows("warehouse", "industrial", ["Battery storage", "Battery-storage site", "Battery storage facility",
    "Grid-scale battery storage", "Battery energy storage system", "Energy storage", "Energy storage facility",
    "Thermal energy storage", "Electricity storage", "Power storage", "Pumped storage", "Pumped hydro storage",
    "Pumped storage power station"]),
  ...rows("warehouse", "industrial", ["Solar farm with battery storage", "Solar farm and battery storage",
    "Solar farm with storage", "Solar PV farm and storage", "Wind farm and storage", "Solar and storage",
    "Solar plus storage", "Solar + storage", "Solar with storage", "Solar and battery storage", "Solar with battery storage",
    "Solar PV with battery storage", "Wind with battery storage", "Solar with a battery storage system",
    "Solar with battery energy storage"]),
  ...rows("warehouse", "industrial", ["Solar array with battery storage", "Solar site with battery storage",
    "Solar project with battery storage", "Solar panels with battery storage", "Solar PV site with battery storage",
    "Solar (PV) with battery storage", "Wind turbine with battery storage", "Wind turbines with battery storage"]),
  ...rows("warehouse", "industrial", ["Factory with battery storage", "Energy storage company office",
    "Office and battery storage"]),
  ...rows("warehouse", "industrial", ["Power distribution substation", "Electricity distribution substation",
    "Distribution substation", "Electricity distribution site", "Power distribution centre",
    "Electricity distribution centre"]),
  ...rows("warehouse", "office", ["Office with battery storage", "Office with solar and battery storage",
    "Office with solar and storage", "Office with solar panels and battery storage", "Office with a battery storage system",
    "Office with on-site battery storage", "Office with battery energy storage", "Office with energy storage"]),
  ...rows("warehouse", "assumed_office", ["Site with battery storage"]),
  ...rows("warehouse", "retail", ["Supermarket with battery storage", "Supermarket with battery energy storage system",
    "Shopping centre with solar and battery storage"]),
  ...rows("warehouse", "agricultural", ["Farm with battery storage", "Farm with solar and battery storage",
    "Farm with battery energy storage", "Agri-PV farm with battery storage", "Agri-PV with storage"]),
  ...rows("warehouse", "residential", ["Home battery storage"]),
  ...rows("warehouse", "hospital", ["Hospital with battery storage"]),
  ...rows("warehouse", "care_home", ["Care home with battery storage"]),
  ...rows("warehouse", "healthcare", ["Clinic with battery storage"]),
  ...rows("assumed_office", "industrial", ["BESS", "BESS site", "Solar with BESS", "Solar and BESS", "Solar panel park",
    "Wind turbine park", "Solar (PV) park"]),
  ...rows("agricultural", "industrial", ["Solar (PV) farm", "Solar photovoltaic (PV) farm", "Solar panel farm",
    "Wind turbine farm", "Farm and BESS"]),
  ...rows("industrial", "agricultural", ["Agri-PV farm", "Agri-PV park", "Agri-solar farm", "Agri solar park",
    "Agri-photovoltaic farm", "Agri-PV solar farm", "Agrivoltaic solar farm", "Agrivoltaic PV farm"]),
];
const kept = [
  // Right, or left alone for the reasons in the c167 spec.
  ...rows("warehouse", "warehouse", ["Storage", "Self storage", "Cold storage", "Warehouse", "Distribution centre",
    "Hydrogen storage", "Solar panel storage"]),
  ...rows("warehouse", "warehouse", ["Energy drinks distribution centre", "Power tools distribution centre",
    "Power tool storage", "Battery warehouse", "Battery distribution centre", "Wind turbine parts depot",
    "Warehouse with battery storage", "Battery storage warehouse"]),
  ...rows("warehouse", "warehouse", ["Data storage", "Data warehouse"]),
  ...rows("warehouse", "warehouse", ["Solar farm, storage", "Solar farm / storage", "Solar panel farm with storage",
    "Farm with solar panels and storage", "Gas storage", "Thermal storage", "Grid storage"]),
  ...rows("data_centre", "data_centre", ["Data centre with battery storage"]),
  ...rows("hotel", "hotel", ["Hotel with battery storage"]),
  ...rows("industrial", "industrial", ["Solar farm", "Solar PV farm", "Wind farm", "Substation", "Energy", "Tank farm",
    "Wind turbine factory", "Solar farm with BESS"]),
  ...rows("industrial", "industrial", ["Wind farm office", "Energy company office", "Mining company office"]),
  ...rows("agricultural", "agricultural", ["Farm", "Farm with PV panels", "Farm with BESS", "Farm with solar and BESS",
    "Agrivoltaic farm", "AgriPV farm"]),
  ...rows("agricultural", "agricultural", ["Farm shop"]),
  ...rows("retail", "retail", ["Solar panel shop", "Retail park"]),
  ...rows("office", "office", ["Office with BESS"]),
  ...rows("data_centre", "data_centre", ["Hyperscaler office"]),
  ...rows("assumed_office", "assumed_office", ["Solar"]),
];
const table = [...changed, ...kept];


eq(table.map(([, main, after]) => main !== after), [...changed.map(() => true), ...kept.map(() => false)],
  "c167 type table: the change rows change class and the kept rows do not");
eq(table.map(([t]) => assetClass(t).key), table.map(([, , after]) => after),
  "type patterns: storage, power and agri-PV texts (c167)");

// No demo asset and no row of the sample portfolio changes class.
const csv = readFileSync(new URL("../../samples/sample-portfolio.csv", import.meta.url), "utf8").trim().split(/\r?\n/);
const column = csv[0].split(",").indexOf("type");
const sampleClasses = ["office", "warehouse", "data_centre", "industrial", "warehouse", "office", "industrial", "office",
  "office", "office", "agricultural", "warehouse"];
eq([SAMPLE_ASSETS.map((a) => assetClass(a.type).key), csv.slice(1).map((l) => assetClass(l.split(",")[column]).key)],
  [sampleClasses, sampleClasses], "c167: the demo and sample assets, P01 to P12, keep their classes");

// The spec's worked example 1 (Phoenix, river flood today): the same curve and damage as a warehouse, less downtime.
const phoenix = (type) => floodImpact([0, 0, 0, 0, 0.2, 1.4], { cls: assetClass(type), region: "NA", protection: 500 });
const battery = phoenix("Battery storage"), goods = phoenix("Warehouse");
ok(Math.abs(battery.ead - 0.00070685) < 1e-8 && Math.abs(goods.ead - 0.00070685) < 1e-8,
  `c167 worked example 1: expected annual damage 0.00070685 for both, got ${battery.ead} and ${goods.ead}`);
ok(Math.abs(battery.downtime_days - 0.3648) < 1e-6 && Math.abs(goods.downtime_days - 1.2464) < 1e-6,
  `c167 worked example 1: downtime 0.3648 and 1.2464 days, got ${battery.downtime_days} and ${goods.downtime_days}`);
