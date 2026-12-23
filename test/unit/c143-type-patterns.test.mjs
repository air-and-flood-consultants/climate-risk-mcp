// c143: "PV" and "photovoltaic" before "farm" or "park" read as "solar" does, a hyphen may stand between the two words, and
// "hyperscaler" reads as "hyperscale" does. Each row: type text, class key on main before the change, class key after it.
// The "main" column was run on main's patterns before they were changed (the item's build notes hold the output).
import { readFileSync } from "node:fs";
import { assetClass } from "../../src/impacts.js";
import { SAMPLE_ASSETS } from "../../src/demo.js";
import { eq } from "./check.mjs";

const rows = (main, after, texts) => texts.map((t) => [t, main, after]);
// "assumed_office" is shown as "Office (assumed: type not recognised)".
const changed = [
  ...rows("agricultural", "industrial", ["Solar PV farm", "Solar PV farms", "PV farm", "PV farms", "Photovoltaic farm",
    "Photovoltaic farms", "Solar photovoltaic farm"]),
  ...rows("agricultural", "industrial", ["Solar-farm", "Solar-farms", "Wind-farm", "Wind-farms", "Wind-farm office"]),
  ...rows("agricultural", "industrial", ["PV-farm", "PVfarm", "Photovoltaic-farm", "Solar PV-farm"]),
  ...rows("assumed_office", "industrial", ["Solar PV park", "Solar PV parks", "PV park", "PV parks", "Photovoltaic park",
    "Photovoltaic parks"]),
  ...rows("assumed_office", "industrial", ["Solar-park", "Solar-parks", "Wind-park", "Wind-parks", "PV-park", "PVpark"]),
  ...rows("assumed_office", "data_centre", ["Hyperscaler", "Hyperscalers", "Hyperscaler DC"]),
  ...rows("office", "data_centre", ["Hyperscaler campus", "Hyperscaler office"]),
];
const kept = [
  // Right, or left alone for the reasons in the c143 spec.
  ...rows("agricultural", "agricultural", ["Farm", "Dairy farm", "Fish farm", "Farm shop", "Farm with PV panels"]),
  ...rows("industrial", "industrial", ["Tank farm", "Wind turbine factory", "Wind farm office", "Solar farm", "Wind farm",
    "Windfarm", "Solar park", "Wind park"]),
  ...rows("data_centre", "data_centre", ["Server farm", "Hyperscale campus", "Hyperscale facility", "Hyperscale DC", "Data DC",
    "Data centre"]),
  ...rows("retail", "retail", ["Solar panel shop", "Retail park"]),
  ...rows("warehouse", "warehouse", ["Data warehouse"]),
  ...rows("assumed_office", "assumed_office", ["Car park", "Multi-storey car park", "Business park"]),
  // Left alone: a text that names two classes (c167).
  ...rows("warehouse", "warehouse", ["Battery storage", "Battery energy storage system", "Energy storage",
    "Solar farm with battery storage"]),
];
const table = [...changed, ...kept];

eq(table.map(([, main, after]) => main !== after), [...changed.map(() => true), ...kept.map(() => false)],
  "c143 type table: the change rows change class and the kept rows do not");
eq(table.map(([t]) => assetClass(t).key), table.map(([, , after]) => after), "type patterns: PV, hyphens and hyperscaler (c143)");

// No demo asset and no row of the sample portfolio changes class.
const csv = readFileSync(new URL("../../samples/sample-portfolio.csv", import.meta.url), "utf8").trim().split(/\r?\n/);
const column = csv[0].split(",").indexOf("type");
const sampleClasses = ["office", "warehouse", "data_centre", "industrial", "warehouse", "office", "industrial", "office",
  "office", "office", "agricultural", "warehouse"];
eq([SAMPLE_ASSETS.map((a) => assetClass(a.type).key), csv.slice(1).map((l) => assetClass(l.split(",")[column]).key)],
  [sampleClasses, sampleClasses], "c143: the demo and sample assets, P01 to P12, keep their classes");
