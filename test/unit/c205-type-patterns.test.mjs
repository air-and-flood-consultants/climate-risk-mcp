// TEMPORARY step 0 (c205 spec, Test plan): print every row's class before any pattern changes. Replaced by the real test.
// Lines 1 to 135 of the spec's type-texts.txt are c167's rows, read from c167's test; lines 136 to 247 are copied here.
import { readFileSync } from "node:fs";
import { assetClass } from "../../src/impacts.js";
import { ok } from "./check.mjs";

const list = (s) => s.trim().split("\n");
const L = { hotel: "H", data_centre: "D", warehouse: "W", care_home: "C", residential: "R", industrial: "I",
  agricultural: "A", retail: "S", hospital: "P", healthcare: "L", office: "O", assumed_office: "U" };
const code = (t) => L[assetClass(t).key];
const blocks = (l) => l.map(code).join("").match(/.{1,10}/g).map((b, i) => `${i * 10 + 1}:${b}`).join(" ");

const src = readFileSync(new URL("./c167-type-patterns.test.mjs", import.meta.url), "utf8");
const [changed, kept] = new Function(`${src.slice(src.indexOf("const rows ="), src.indexOf("const table ="))}; return [changed, kept];`)();
const first = [...changed, ...kept];
const rest = list(`
Solar panels with storage
Solar array with storage
Solar site with storage
Solar project with storage
Wind turbines with storage
Solar (PV) with storage
Solar PV array and storage
Solar sites and storage
Solar plant with storage
Solar power plant with storage
Solar energy and storage
Renewable energy and storage
Renewables and storage
Solar farm with on-site storage
Solar farm with co-located storage
Solar farm with a storage system
Solar storage
Solar PV storage
Solar and wind storage
Wind and solar storage
Electricity transmission and distribution
Power transmission and distribution
Power generation and distribution
Power generation, transmission and distribution
Electrical distribution site
Electrical distribution network
Office with solar power and storage
Office with solar energy and storage
Office with solar panels and storage
Office with solar array and storage
Office with solar and on-site storage
Office with solar storage
Site with solar panels and storage
Supermarket with solar panels and storage
Agri-PV storage
Home with solar panels and storage
Hospital with solar panels and storage
Care home with solar panels and storage
Clinic with solar panels and storage
Renewables with BESS
Solar array farm with BESS
Food production and distribution
Food and drink distribution
Power supply and distribution
Transmission and distribution
Electrical distribution centre
Electrical goods distribution centre
Solar panel distribution centre
Hydroelectric storage
Oil storage terminal
Distribution sub-station
Solar/storage
Solar and tyre storage
Solar farm with parts storage
Solar thermal storage
Wind turbine storage
Warehouse and BESS
Hotel with solar panels and storage
Hotel and BESS
Solar farm and BESS
Wind farm and energy storage
Factory and BESS
Substation and BESS
School and BESS
Commercial solar and BESS
Farmland BESS
Battery storage and office
Electrical distribution substation
Solar array
Renewables
Office and BESS
Office & BESS
Office plus BESS
Office + BESS
Office building and BESS
Office and energy storage
Office and battery energy storage
Hospital and BESS
Hospital and battery storage
Clinic and BESS
Supermarket and BESS
Retail park and BESS
Shopping centre and battery storage
Farm and battery storage
Solar power station with storage
Wind power station and storage
Solar station with storage
Solar facility with storage
Solar system with storage
Solar installation with storage
Solar generation and storage
Renewable generation and storage
Solar panel array with storage
Solar panel site and storage
Energy distribution network
AgriPV storage
AgriPV with storage
Agrivoltaic storage
Renewables and BESS
Electrical distribution
Electrical distribution company
Energy distribution centre
Solar farm with large-scale storage
Solar goods storage
Solar farm and grain storage
Power plant with storage
Office tower and BESS
Hospital wing and BESS
Office/BESS
Office, BESS
Bank and BESS
Commercial and community solar with storage`);
const probes = list(`
Solar (PV) array with storage
Solar (PV) panels with storage
Solar (PV) plant with storage
Solar (PV) system with storage
Solar (PV) array with battery storage
Solar (PV) power plant with storage
Solar (photovoltaic) plant with storage
Solar (PV) farm with storage
Solar photovoltaics with storage
Photovoltaics and storage
Solar photovoltaic plant with storage
Solar PV power plant with storage
Solar energy generation facility with storage
Solar power generation facility with storage
Solar power generation plant site with storage
Renewable energy park with storage
Renewable energy facility with storage
Renewables site and storage
Wind energy project with storage
Solar-plus-storage
Solar+storage
Solar panels & storage
Solar panels plus battery storage
Solar panels and a battery
Solar farm with onsite storage
Solar farm with colocated storage
Solar farm with on-site battery storage
Solar farm with an on-site storage unit
Solar thermal plant with storage
Concentrated solar power plant with storage
Offshore wind farm with storage
Solar and wind farm with storage
Solar plant and tool storage
Solar panel installation and storage
Solar installation and van storage
Solar panel and tool storage
Solar panel system storage
Wind turbine and storage
Wind turbine blade storage
Solar system distribution
Renewable goods storage
Solar storage warehouse
Solar storage depot
Renewables distribution centre
Agrivoltaics and storage
AgriPV plant with storage
AgriPV farm with storage
AgriPV system and storage
AgriPV energy storage
Agri-PV system with storage
Agrivoltaic system with BESS
AgriPV with BESS
Energy transmission and distribution
Energy generation and distribution
Energy distribution system
Energy distribution site
Energy distribution
Energy distribution company
Electrical distribution system
Electrical distribution substations
Electrical transmission & distribution
Electricity transmission, distribution
Electricity generation, transmission and distribution
Power generation + distribution
Power transmission and distribution equipment
Electrical goods transmission and distribution
Office with electrical distribution site
Office and electrical distribution site
Superstore and BESS
Bookshop and BESS
Megamall and BESS
Polyclinic and BESS
Drugstore and battery storage
Superstore and battery storage
Superstore with BESS
Bank branch and BESS
Headquarters and BESS
Offices and battery storage
Medical centre and BESS
Health centre and battery storage
Hospital campus and BESS
Greenhouse and BESS
Greenhouses and BESS
Dairy farm and BESS
Battery farm and BESS
Farm and solar panels with storage
Farm shop and BESS
Office and solar farm
Office and solar storage
Office and wind farm with storage
Office and power station
Energy storages
Office and energy company
Commercial and industrial battery storage
Commercial & industrial BESS
Commercial and utility-scale solar with storage
Retail and commercial solar with storage
Campus and BESS
Office and BESS site
Shop & battery storage
Home and BESS
Hotel and battery storage
Care home and BESS
Data centre and BESS
Warehouse and battery storage
Cold store and BESS
Factory and battery storage`);
// the rows of conditions 2, 4 and 5 that are in neither list, and the texts the CHANGELOG names
const extra = ["Photovoltaics with storage", "Small site and BESS", "Small unit and BESS", "Workshop and BESS",
  "Supermall and BESS", "Minimall and BESS", "Agri-PV energy storage", "Office and electricity distribution site",
  "Hospital solar storage", "Office solar storage", "Electricity transmission", "Office with power storage",
  "Office with solar power and battery storage", "Office with solar energy and battery storage", "Agro-PV farm"];

// "now" for lines 136 to 247: the spec's tables
const span = (a, b, k) => Array.from({ length: b - a + 1 }, (_, i) => [a + i, k]);
const spec = new Map([...span(136, 174, "W"), [175, "U"], [176, "A"], ...span(177, 192, "W"), ...span(193, 194, "H"),
  ...span(195, 203, "I"), ...span(204, 205, "U"), ...span(206, 219, "I"), ...span(220, 233, "W"), [234, "I"],
  ...span(235, 241, "W"), ...span(242, 247, "I")]);
const all = [...first.map(([t]) => t), ...rest];
const off = all.map((t, i) => [i + 1, t, code(t), i < first.length ? L[first[i][2]] : spec.get(i + 1)])
  .filter(([, , got, want]) => got !== want);

ok(false, `STEP0 spec(${first.length}+${rest.length}=${all.length}) ${blocks(all)} | differs from "now": ${JSON.stringify(off)}`);
ok(false, `STEP0 probes(${probes.length}) ${blocks(probes)}`);
ok(false, `STEP0 extra(${extra.length}) ${blocks(extra)}`);
