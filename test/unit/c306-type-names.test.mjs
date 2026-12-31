// c306: "plant" straight after "agriculture" and before "product(s)" or "production" is not an industrial word; a second list
// of words (plurals, and names that say what is made on the site) is tried only where no pattern matches; "energies",
// "wineries" and "complexes" read inside the lists of two patterns as their singulars do; and columns headed `Site activity`
// or `Industry` are read as the type where no other column gives it. The module's mapper (src/input.js) and the card's own
// copy (src/app.html) are both run. Each row: type text, class key on main before the change, class key after it. The "main"
// column was run on main's patterns before they were changed (the item's build notes).
import { readFileSync } from "node:fs";
import { assetClass, floodImpact, fireImpact, CLASS_LIST } from "../../src/impacts.js";
import { mapHeaders, cleanAssets } from "../../src/input.js";
import { SAMPLE_ASSETS } from "../../src/demo.js";
import { unreadSums, unreadNote, readSum, moneyMarks, mixedCurrencies, mixedNote } from "../../src/sums.js";
import { ok, eq } from "./check.mjs";

const rows = (main, after, texts) => texts.map((t) => [t, main, after]);
const NONE = "assumed_office";   // shown as "Office (assumed: type not recognised)"
const changed = [
  ...rows("industrial", "agricultural", ["Agriculture (plant product)", "Agriculture (Plant Production)",
    "Agriculture - plant production", "Agriculture: plant product"]),
  // Plurals inside a list of one of the two patterns
  ...rows("industrial", "agricultural", ["Wineries and battery storage", "Wineries and BESS"]),
  ...rows("industrial", "office", ["Office complexes and battery storage"]),
  ...rows("warehouse", "industrial", ["Renewable energies storage", "Renewable energies and storage",
    "Renewable energies distribution network", "Renewable energies generation and distribution"]),
  ...rows("warehouse", "office", ["Office with renewable energies storage"]),
  // The second list
  ...rows(NONE, "industrial", ["Utilities", "Water utilities", "Electric utilities", "Electricity utilities", "Gas utilities",
    "Public utilities", "Water utilities and sewerage", "Factories", "Gigafactories", "Food factories", "Foundries",
    "Renewable energies"]),
  ...rows(NONE, "industrial", ["Beverage production", "Food production", "Drinks production", "Forest products production",
    "Paper production", "Luxury goods production", "Textile production", "Apparel production", "Machinery production",
    "Automotive production", "Electrical equipment production", "Construction material", "Construction materials production",
    "Oil, gas", "Oil and gas", "Oil & gas", "Oil production", "Oil and gas production", "Olive oil production"]),
  ...rows(NONE, "agricultural", ["Aquaculture and fishing", "Aquaculture", "Wineries"]),
  ...rows(NONE, "data_centre", ["Data DCs", "Hosting DCs", "DCs for hosting"]),
  ...rows(NONE, "office", ["HQs", "HQs and battery storage"]),
];
const kept = [
  ...rows("industrial", "industrial", ["Agricultural machinery plant", "Agriculture plant",
    "Agriculture (plant production) and processing plant", "Plant products", "Concrete plant products",
    "Food processing plant", "Food production plant", "Power plant", "Utility office"]),
  ...rows("agricultural", "agricultural", ["Agriculture (livestock products)", "Agricultural production", "Crop production",
    "Agri-food production", "Farm food production", "Fish farm", "Winery and battery storage"]),
  ...rows("retail", "retail", ["Food retail", "Food store", "Paper shop", "Textile shop", "Apparel store", "Luxury goods shop",
    "Automotive retail", "Construction materials store", "Food production shop", "Utilities shop", "Factories and shops",
    "Wineries and shops", "Aquaculture shop"]),
  ...rows("office", "office", ["Utilities office", "Office, utilities included", "Factories and offices",
    "Commercial factories", "Renewable energies office", "Food production office", "Paper production office",
    "Construction materials office", "Oil and gas company office", "Aquaculture office", "Hosting DCs office",
    "Office complex and battery storage"]),
  ...rows("residential", "residential", ["Flat, utilities included", "Houses and factories"]),
  ...rows("warehouse", "warehouse", ["Food production and distribution", "Construction materials wholesale",
    "Factories and warehouses", "Gas storage", "Renewable energies distribution", "TotalEnergies storage"]),
  ...rows(NONE, NONE, ["Food court", "Food & Beverage", "Restaurant", "Production", "Film production",
    "Music production studio", "Machinery showroom", "Construction materials merchant",
    "Oil and gas services", "Gas station", "Petrol station", "Fishing", "TotalEnergies", "DCs", "Water service providers",
    "Textiles", "Telecoms site", "Transport services", "Construction", "Villa, utilities included",
    "Studio, utilities included", "Student accommodation, utilities included", "Villa, all utilities paid",
    "Studio with utilities", "Villa, utilities extra"]),
];
const table = [...changed, ...kept];
// 74 kept rows, not the spec's 75: c310 made "Livestock production" agricultural, and its row is in c310's test now.
eq([changed.length, kept.length], [51, 74], "c306 type table: the spec's counts");
eq(table.map(([, main, after]) => main !== after), [...changed.map(() => true), ...kept.map(() => false)],
  "c306 type table: the change rows change class and the kept rows do not");
eq(table.filter(([t, , after]) => assetClass(t).key !== after).map(([t, , after]) => [t, assetClass(t).key, after]), [],
  "c306: each type text gives its class");

// Three more plurals of single words, which the build's print of singular beside plural found (the spec: any such plural
// joins the list). Kept out of the counts above.
const found = [
  ...rows(NONE, "data_centre", ["Hyperscales"]),
  ...rows(NONE, "industrial", ["Minings", "BESSs", "BESSes"]),
  ...rows("office", "office", ["Office and BESSs"]),
];
eq(found.filter(([t, , after]) => assetClass(t).key !== after).map(([t, , after]) => [t, assetClass(t).key, after]), [],
  "c306: the plurals found by the print give their singular's class");

// ---- labels
eq(["HQs", "Food court", "Transport services", "Villa, utilities included"].map((t) => assetClass(t).label),
  ["Office", "Office (assumed: type not recognised)", "Office (assumed: type not recognised)", "Office (assumed: type not recognised)"],
  "c306: labels");

// ---- the second list names classes that exist and adds none: a changed text of each reads as the very class of a class word
eq(CLASS_LIST.length, 11, "c306: still eleven classes");
for (const [late, word, key] of [["Hosting DCs", "Hosting DC", "data_centre"], ["Utilities", "Utility", "industrial"],
  ["Aquaculture", "Farm", "agricultural"], ["HQs", "HQ", "office"]]) {
  ok(assetClass(late) === assetClass(word) && assetClass(late).key === key && CLASS_LIST.some((c) => c.key === key),
    `c306: "${late}" reads as the class "${word}" does (${key})`);
}

// ---- the spec's worked example (Phoenix, river flood today). "Office" and "Industrial" stand for the classes main gave.
const phoenix = (type) => floodImpact([0, 0, 0, 0, 0.2, 1.4], { cls: assetClass(type), region: "NA", protection: 500 });
for (const [type, ead, days] of [["Office", 0.00051718, 1.0564], ["Food production", 0.00070685, 0.3648],
  ["Industrial", 0.00070685, 0.3648], ["Agriculture (plant production)", 0.00070685, 0.3952]]) {
  const got = phoenix(type);
  ok(Math.abs(got.ead - ead) < 1e-8 && Math.abs(got.downtime_days - days) < 1e-6,
    `c306 worked example, ${type}: damage ${ead} and ${days} days, got ${got.ead} and ${got.downtime_days}`);
}
// The largest move for a file whose type is first read from a new column: an office's figures to a home's, after a wildfire
for (const [type, days] of [["Office", 12.915], ["Residential", 64.575]]) {
  const got = fireImpact(1, assetClass(type)).downtime_days;
  ok(Math.abs(got - days) < 1e-6, `c306: ${type}, ${days} days after a wildfire, got ${got}`);
}

// ---- the two new column names, in both copies of the reader
const html = readFileSync(new URL("../../src/app.html", import.meta.url), "utf8");
const cut = (name) => (html.match(new RegExp(`^  function ${name}\\([^]*?^  \\}$`, "m")) || [""])[0];
const piece = (html.match(/^  var ALIASES = [^]*?^  function takeRows\([^]*?^  \}$/m) || [""])[0];
const uploadSrc = cut("uploadHtml");
ok(piece.length > 300 && uploadSrc.length > 300, "c306: the card's functions were found in app.html");
const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const S = { upload: {} };
const card = new Function("S", "render", "esc", "CFG", "unreadSums", "unreadNote", "readSum", "moneyMarks", "mixedCurrencies", "mixedNote", `${piece}\n${uploadSrc}\nreturn { mapHeaders: mapHeaders, takeRows: takeRows, uploadHtml: uploadHtml };`)(
  S, () => {}, esc, { maxAssets: 250, maxGeocode: 25 }, unreadSums, unreadNote, readSum, moneyMarks, mixedCurrencies, mixedNote);
const load = (header, lines) => { S.upload = {}; card.takeRows([header, ...lines], "file.csv"); return { upload: S.upload, page: card.uploadHtml() }; };
const sorted = (map) => Object.fromEntries(Object.keys(map).sort().map((k) => [k, map[k]]));
const BASE = ["Name", "Latitude", "Longitude"], AT = ["Site 1", "33.4", "-112.0"];
// The columns after name and coordinates, their cells, and the header that must give the type (null: none does)
const reads = (what, headers, cells, want) => {
  const header = [...BASE, ...headers], line = [...AT, ...cells];
  const mod = mapHeaders(header, [line]), own = card.mapHeaders(header, [line], []);
  eq(sorted(own), sorted(mod), `c306 ${what}: the two copies agree`);
  eq(mod.type == null ? null : header[mod.type], want, `c306 ${what}`);
};

for (const h of ["Site activity", "Site_Activity", "Industry"]) {
  reads(`${h} alone`, [h], ["Food production"], h);
  const { upload, page } = load([...BASE, h], [[...AT, "Food production"]]);
  const a = cleanAssets(upload.rows).assets[0];
  eq([upload.map.type, a.type, assetClass(a.type).label], [3, "Food production", "Industrial"], `c306: ${h} gives the type and its class`);
  ok(page.includes(`<span class="maptag">type ← ${h}</span>`) && !page.includes("Columns not read") && !page.includes("No type column was read"),
    `c306 card: "Columns used" shows ${h}, and nothing says a column was not read`);
}
// Each pair in both orders: the first named wins wherever it stands
const beats = (winner, winnerCell, loser, loserCell) => {
  reads(`${winner} beats ${loser}`, [winner, loser], [winnerCell, loserCell], winner);
  reads(`${winner} beats ${loser}, which stands first`, [loser, winner], [loserCell, winnerCell], winner);
};
beats("Activity", "Retail", "Site activity", "Warehouse");
beats("Type", "Retail", "Site activity", "Warehouse");
beats("Site activity", "Retail", "Occupancy", "Occupied");
beats("Site activity", "Retail", "Occupancy type", "Warehouse");
beats("Site activity", "Retail", "Industry", "Warehouse");
beats("Occupancy", "Occupied", "Industry", "Warehouse");
beats("Line of business", "Retail", "Industry", "Warehouse");
beats("Type", "Retail", "Industry", "Warehouse");
beats("Sector", "Retail", "Industry", "Warehouse");
reads("Industry beside an Occupancy column of percentages", ["Occupancy", "Industry"], ["95%", "Warehouse"], "Industry");
for (const h of ["Site activity", "Industry"]) {
  const header = [...BASE, h, "OccupancyCode"], line = [...AT, "Warehouse", "1154"];
  const want = { name: 0, latitude: 1, longitude: 2, oed_occupancy: 4 };
  eq([sorted(mapHeaders(header, [line])), sorted(card.mapHeaders(header, [line], []))], [sorted(want), sorted(want)], `c306: OccupancyCode beside ${h}`);
  for (const cell of ["95%", "1154"]) {
    reads(`${h} holding ${cell}`, [h], [cell], null);
    const { page } = load([...BASE, h], [[...AT, cell]]);
    ok(page.includes(`Passed over, because no more than half of the filled cells are words without a percentage: ${h}.`) && page.includes(`Columns not read: ${h}.`),
      `c306 card: ${h} holding ${cell} is named as passed over`);
  }
}
reads("Industry code is not read", ["Industry code"], ["Food production"], null);
reads("Industry group is not read", ["Industry group"], ["Food production"], null);
// In a column that is read, an empty cell stays "no type given" and an unknown text is "type not recognised"
const mixed = load([...BASE, "Industry"], [[...AT, "Food production"], [...AT, ""], [...AT, "Transport services"]]);
eq(cleanAssets(mixed.upload.rows).assets.map((a) => assetClass(a.type).label),
  ["Industrial", "Office (assumed: no type given)", "Office (assumed: type not recognised)"], "c306: the cells of an Industry column");

// ---- no demo asset and no row of the sample portfolio changes class
const csv = readFileSync(new URL("../../samples/sample-portfolio.csv", import.meta.url), "utf8").trim().split(/\r?\n/);
const column = csv[0].split(",").indexOf("type");
const sampleClasses = ["office", "warehouse", "data_centre", "industrial", "warehouse", "office", "industrial", "office",
  "office", "office", "agricultural", "warehouse"];
eq([SAMPLE_ASSETS.map((a) => assetClass(a.type).key), csv.slice(1).map((l) => assetClass(l.split(",")[column]).key)],
  [sampleClasses, sampleClasses], "c306: the demo and sample assets, P01 to P12, keep their classes");
