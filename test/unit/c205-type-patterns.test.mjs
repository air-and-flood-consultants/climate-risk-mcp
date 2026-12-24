// c205: more solar, wind and power network texts are no longer warehouses, and a battery joined by "and" to a named farm,
// shop, hospital, clinic or office no longer sets the class. Each row: type text, class key on main before the change (main
// with c167), class key after it. The "main" column was run on main's patterns before they were changed (the item's build
// notes).
import { readFileSync } from "node:fs";
import { assetClass, floodImpact, floodDamageRatio } from "../../src/impacts.js";
import { SAMPLE_ASSETS } from "../../src/demo.js";
import { ok, eq } from "./check.mjs";

const rows = (main, after, texts) => texts.map((t) => [t, main, after]);
// "assumed_office" is shown as "Office (assumed: type not recognised)".
const changed = [
  ...rows("warehouse", "industrial", ["Solar panels with storage", "Solar array with storage", "Solar site with storage",
    "Solar project with storage", "Wind turbines with storage", "Solar (PV) with storage", "Solar PV array and storage",
    "Solar sites and storage", "Solar plant with storage", "Solar power plant with storage", "Solar energy and storage",
    "Renewable energy and storage", "Renewables and storage"]),
  ...rows("warehouse", "industrial", ["Solar farm with on-site storage", "Solar farm with co-located storage",
    "Solar farm with a storage system", "Solar panel farm with storage", "Solar storage", "Solar PV storage",
    "Solar and wind storage", "Wind and solar storage"]),
  ...rows("warehouse", "industrial", ["Solar power station with storage", "Wind power station and storage",
    "Solar station with storage", "Solar facility with storage", "Solar system with storage",
    "Solar installation with storage", "Solar generation and storage", "Renewable generation and storage",
    "Solar panel array with storage", "Solar panel site and storage"]),
  ...rows("warehouse", "industrial", ["Solar (PV) array with storage", "Solar (PV) system with storage",
    "Photovoltaics with storage", "AgriPV plant with storage"]),
  ...rows("warehouse", "industrial", ["Electricity transmission and distribution", "Power transmission and distribution",
    "Power generation and distribution", "Power generation, transmission and distribution", "Electrical distribution site",
    "Electrical distribution network", "Energy distribution network"]),
  ...rows("warehouse", "industrial", ["Office with solar power and storage", "Office with solar energy and storage"]),
  ...rows("warehouse", "office", ["Office with solar panels and storage", "Office with solar array and storage",
    "Office with solar and on-site storage", "Office with solar storage"]),
  ...rows("warehouse", "assumed_office", ["Site with solar panels and storage"]),
  ...rows("warehouse", "retail", ["Supermarket with solar panels and storage"]),
  ...rows("warehouse", "agricultural", ["Farm with solar panels and storage", "Agri-PV storage", "AgriPV storage",
    "AgriPV with storage", "Agrivoltaic storage"]),
  ...rows("warehouse", "residential", ["Home with solar panels and storage"]),
  ...rows("warehouse", "hospital", ["Hospital with solar panels and storage"]),
  ...rows("warehouse", "care_home", ["Care home with solar panels and storage"]),
  ...rows("warehouse", "healthcare", ["Clinic with solar panels and storage"]),
  ...rows("assumed_office", "industrial", ["Renewables with BESS", "Solar (PV) array with battery storage"]),
  ...rows("agricultural", "industrial", ["Solar array farm with BESS"]),
  ...rows("industrial", "office", ["Office and BESS", "Office & BESS", "Office plus BESS", "Office + BESS",
    "Office building and BESS", "Office and battery storage", "Office and energy storage",
    "Office and battery energy storage", "Commercial and community solar with storage"]),
  ...rows("industrial", "hospital", ["Hospital and BESS", "Hospital and battery storage"]),
  ...rows("industrial", "healthcare", ["Clinic and BESS", "Polyclinic and BESS"]),
  ...rows("industrial", "retail", ["Supermarket and BESS", "Retail park and BESS", "Shopping centre and battery storage",
    "Superstore and BESS", "Bookshop and BESS", "Megamall and BESS", "Retail and commercial solar with storage"]),
  ...rows("industrial", "agricultural", ["Farm and BESS", "Farm and battery storage"]),
];
const kept = [
  // Right, or left alone for the reasons in the c205 spec and the orchestrator's conditions.
  ...rows("warehouse", "warehouse", ["Food production and distribution", "Food and drink distribution",
    "Power supply and distribution", "Transmission and distribution", "Electrical distribution",
    "Electrical distribution company", "Electrical distribution centre", "Electrical goods distribution centre",
    "Energy distribution centre", "Solar panel distribution centre", "Energy distribution", "Energy distribution company"]),
  ...rows("warehouse", "warehouse", ["Hydroelectric storage", "Oil storage terminal", "Distribution sub-station",
    "Solar/storage", "Solar and tyre storage", "Solar farm with parts storage", "Solar thermal storage",
    "Wind turbine storage", "Warehouse and BESS", "Solar farm with large-scale storage", "Solar goods storage",
    "Solar farm and grain storage", "Power plant with storage"]),
  ...rows("hotel", "hotel", ["Hotel with solar panels and storage", "Hotel and BESS"]),
  ...rows("industrial", "industrial", ["Solar farm and BESS", "Wind farm and energy storage", "Factory and BESS",
    "Substation and BESS", "School and BESS", "Commercial solar and BESS", "Farmland BESS", "Battery storage and office",
    "Electrical distribution substation", "Renewables and BESS"]),
  // The battery rule does not reach these.
  ...rows("industrial", "industrial", ["Office tower and BESS", "Hospital wing and BESS", "Office/BESS", "Office, BESS",
    "Bank and BESS"]),
  // "small" ends in "mall", so the word list is matched from the start of a word.
  ...rows("industrial", "industrial", ["Small site and BESS", "Small unit and BESS", "Workshop and BESS"]),
  ...rows("assumed_office", "assumed_office", ["Solar array", "Renewables"]),
];
const table = [...changed, ...kept];

eq([changed.length, kept.length], [84, 47], "c205 type table: the counts the CHANGELOG quotes");
eq(table.map(([, main, after]) => main !== after), [...changed.map(() => true), ...kept.map(() => false)],
  "c205 type table: the change rows change class and the kept rows do not");
eq(table.map(([t]) => assetClass(t).key), table.map(([, , after]) => after),
  "type patterns: solar, power network and battery texts (c205)");

// The list of farm, shop, hospital, clinic and office words in the industrial pattern is tied to the classes: each word,
// standing alone, reads as a class after industrial in the order. The list is read from the source, so a word added to it
// is checked too. Two entries are not whole words: "agri" is a stem, tested as "agritech", and "headquarter" is tested as
// "headquarters".
const source = readFileSync(new URL("../../src/impacts.js", import.meta.url), "utf8");
const start = source.indexOf("\\b(?:agri|farm|");
const words = source.slice(start + "\\b(?:".length, source.indexOf(")[a-z]*", start)).split("|")
  .map((w) => w.replace("(?!y)", ""));
const whole = { agri: "agritech", headquarter: "headquarters" };
const read = words.map((w) => [whole[w] || w, assetClass(whole[w] || w).key]);
console.log(`c205 battery word list: ${read.map(([w, k]) => `${w}=${k}`).join(", ")}`);
const early = ["hotel", "data_centre", "warehouse", "care_home", "residential", "industrial"];
ok(start > 0 && words.length >= 28 && words.every((w) => /^[a-z]+$/.test(w)),
  `c205: the word list is read from the pattern, got ${JSON.stringify(words)}`);
eq(read.filter(([, key]) => early.includes(key)), [], "c205: no word of the list reads as industrial or an earlier class");

// No demo asset and no row of the sample portfolio changes class.
const csv = readFileSync(new URL("../../samples/sample-portfolio.csv", import.meta.url), "utf8").trim().split(/\r?\n/);
const column = csv[0].split(",").indexOf("type");
const sampleClasses = ["office", "warehouse", "data_centre", "industrial", "warehouse", "office", "industrial", "office",
  "office", "office", "agricultural", "warehouse"];
eq([SAMPLE_ASSETS.map((a) => assetClass(a.type).key), csv.slice(1).map((l) => assetClass(l.split(",")[column]).key)],
  [sampleClasses, sampleClasses], "c205: the demo and sample assets, P01 to P12, keep their classes");

// The spec's worked examples (Phoenix, river flood today).
const phoenix = (type) => floodImpact([0, 0, 0, 0, 0.2, 1.4], { cls: assetClass(type), region: "NA", protection: 500 });
const panels = phoenix("Solar panels with storage"), hospital = phoenix("Hospital and BESS");
ok(Math.abs(panels.ead - 0.00070685) < 1e-8 && Math.abs(panels.downtime_days - 0.3648) < 1e-6,
  `c205 worked example 1: damage 0.00070685 and 0.3648 days, got ${panels.ead} and ${panels.downtime_days}`);
ok(Math.abs(hospital.ead - 0.00051718) < 1e-8 && Math.abs(hospital.downtime_days - 1.4592) < 1e-6,
  `c205 worked example 2: damage 0.00051718 and 1.4592 days, got ${hospital.ead} and ${hospital.downtime_days}`);

// The curve ratios the CHANGELOG quotes: commercial and residential over industrial at 0.5 m.
const quoted = [["EU", 1.000, 1.667], ["NA", 0.740, 1.372], ["CS", 0.916, 0.736], ["AS", 1.332, 1.155],
  ["AF", 5.127, 3.492], ["OC", 0.805, 1.599]];
const ratio = (occ, region) => floodDamageRatio(0.5, occ, region) / floodDamageRatio(0.5, "ind", region);
eq(quoted.filter(([r, com, res]) => !(Math.abs(ratio("com", r) - com) < 0.001 && Math.abs(ratio("res", r) - res) < 0.001)),
  [], "c205: commercial and residential over industrial at 0.5 m, by region");

// ---- TEMPORARY, after the change: a record for the build notes. Removed before the build is submitted. ----
{
  const L = { hotel: "H", data_centre: "D", warehouse: "W", care_home: "C", residential: "R", industrial: "I",
    agricultural: "A", retail: "S", hospital: "P", healthcare: "L", office: "O", assumed_office: "U" };
  const code = (t) => L[assetClass(t).key];
  const blocks = (l) => l.map(code).join("").match(/.{1,10}/g).map((b, i) => `${i * 10 + 1}:${b}`).join(" ");
  const probes = `
Solar (PV) array with storage|Solar (PV) panels with storage|Solar (PV) plant with storage|Solar (PV) system with storage
Solar (PV) array with battery storage|Solar (PV) power plant with storage|Solar (photovoltaic) plant with storage
Solar (PV) farm with storage|Solar photovoltaics with storage|Photovoltaics and storage|Solar photovoltaic plant with storage
Solar PV power plant with storage|Solar energy generation facility with storage|Solar power generation facility with storage
Solar power generation plant site with storage|Renewable energy park with storage|Renewable energy facility with storage
Renewables site and storage|Wind energy project with storage|Solar-plus-storage|Solar+storage|Solar panels & storage
Solar panels plus battery storage|Solar panels and a battery|Solar farm with onsite storage|Solar farm with colocated storage
Solar farm with on-site battery storage|Solar farm with an on-site storage unit|Solar thermal plant with storage
Concentrated solar power plant with storage|Offshore wind farm with storage|Solar and wind farm with storage
Solar plant and tool storage|Solar panel installation and storage|Solar installation and van storage
Solar panel and tool storage|Solar panel system storage|Wind turbine and storage|Wind turbine blade storage
Solar system distribution|Renewable goods storage|Solar storage warehouse|Solar storage depot|Renewables distribution centre
Agrivoltaics and storage|AgriPV plant with storage|AgriPV farm with storage|AgriPV system and storage|AgriPV energy storage
Agri-PV system with storage|Agrivoltaic system with BESS|AgriPV with BESS|Energy transmission and distribution
Energy generation and distribution|Energy distribution system|Energy distribution site|Energy distribution
Energy distribution company|Electrical distribution system|Electrical distribution substations
Electrical transmission & distribution|Electricity transmission, distribution
Electricity generation, transmission and distribution|Power generation + distribution
Power transmission and distribution equipment|Electrical goods transmission and distribution
Office with electrical distribution site|Office and electrical distribution site|Superstore and BESS|Bookshop and BESS
Megamall and BESS|Polyclinic and BESS|Drugstore and battery storage|Superstore and battery storage|Superstore with BESS
Bank branch and BESS|Headquarters and BESS|Offices and battery storage|Medical centre and BESS
Health centre and battery storage|Hospital campus and BESS|Greenhouse and BESS|Greenhouses and BESS|Dairy farm and BESS
Battery farm and BESS|Farm and solar panels with storage|Farm shop and BESS|Office and solar farm|Office and solar storage
Office and wind farm with storage|Office and power station|Energy storages|Office and energy company
Commercial and industrial battery storage|Commercial & industrial BESS|Commercial and utility-scale solar with storage
Retail and commercial solar with storage|Campus and BESS|Office and BESS site|Shop & battery storage|Home and BESS
Hotel and battery storage|Care home and BESS|Data centre and BESS|Warehouse and battery storage|Cold store and BESS
Factory and battery storage`.trim().split(/\||\n/);
  const extra = ["Photovoltaics with storage", "Small site and BESS", "Small unit and BESS", "Workshop and BESS",
    "Supermall and BESS", "Minimall and BESS", "Agri-PV energy storage", "Office and electricity distribution site",
    "Hospital solar storage", "Office solar storage", "Electricity transmission", "Office with power storage",
    "Office with solar power and battery storage", "Office with solar energy and battery storage", "Agro-PV farm"];
  ok(false, `AFTER probes(${probes.length}) ${blocks(probes)}`);
  ok(false, `AFTER extra(${extra.length}) ${blocks(extra)}`);
  // Condition 5: the reviewer's fix (no word boundary before the list), tried and not taken.
  const lineOf = (key) => source.split("\n").find((l) => l.includes(`key: "${key}", re: /`));
  const literal = (key) => lineOf(key).slice(lineOf(key).indexOf("re: /") + 5, lineOf(key).indexOf("/i,"));
  const fix = new RegExp(literal("industrial").replace("\\b(?:agri|farm|", "(?:agri|farm|"), "i");
  ok(false, `AFTER reviewer fix, still matched by industrial: ${["Small site and BESS", "Small unit and BESS",
    "Workshop and BESS", "Superstore and BESS", "Bookshop and BESS", "Megamall and BESS", "Polyclinic and BESS"]
    .map((t) => `${t}=${fix.test(t)}`).join("; ")}`);
  // The CHANGELOG quotes the patterns as they are in the source.
  const log = readFileSync(new URL("../../CHANGELOG.md", import.meta.url), "utf8");
  const last = literal("industrial").slice(literal("industrial").indexOf("(?<!\\b(?:with|"));
  ok(false, `AFTER CHANGELOG quotes warehouse=${log.includes(`\`/${literal("warehouse")}/i\``)} industrial_last_part=${log.includes(`\`${last}\``)}`);
  // Every row of the spec's type-texts.txt (247) is in c167's test or above, with the 15 rows of the conditions on top.
  const c167 = readFileSync(new URL("./c167-type-patterns.test.mjs", import.meta.url), "utf8");
  const [a, b] = new Function(`${c167.slice(c167.indexOf("const rows ="), c167.indexOf("const table ="))}; return [changed, kept];`)();
  const texts = [...a, ...b, ...table].map(([t]) => t);
  ok(false, `AFTER coverage c167=${a.length}+${b.length} c205=${changed.length}+${kept.length} rows=${texts.length} distinct=${new Set(texts).size}`);
}
