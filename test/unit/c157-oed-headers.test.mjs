// c157: an insurer's Open Exposure Data (OED) location file loads with names, references, countries, values and types.
// The module's mapper (src/input.js) and the card's own copy (src/app.html) are both run, and must agree.
import { readFileSync } from "node:fs";
import { mapHeaders, cleanAssets, oedType, OED_CLASS } from "../../src/input.js";
import { assetClass } from "../../src/impacts.js";
import { screenPortfolio, buildResult } from "../../src/screen.js";
import { unreadSums, unreadNote, readSum, moneyMarks, mixedCurrencies, mixedNote } from "../../src/sums.js";
import { fakeEnv } from "../env.mjs";
import { ok, eq } from "./check.mjs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const cols = (line) => line.split(",");
const sorted = (map) => Object.fromEntries(Object.keys(map).sort().map((k) => [k, map[k]]));

// ---- the card's functions, cut out of src/app.html and run
const html = read("../../src/app.html");
const piece = (html.match(/^  var ALIASES = [^]*?^  function takeRows\([^]*?^  \}$/m) || [""])[0];
const uploadSrc = (html.match(/^  function uploadHtml\([^]*?^  \}$/m) || [""])[0];
ok(piece.length > 500 && uploadSrc.length > 500, "c157: the card's mapper, takeRows and uploadHtml were found in app.html");
const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const S = { upload: {} };
// unreadSums and unreadNote are src/sums.js, which the build puts into the card (c214)
const card = new Function("S", "render", "esc", "CFG", "unreadSums", "unreadNote", "readSum", "moneyMarks", "mixedCurrencies", "mixedNote", `${piece}\n${uploadSrc}\nreturn { mapHeaders: mapHeaders, takeRows: takeRows, uploadHtml: uploadHtml };`)(
  S, () => {}, esc, { maxAssets: 250, maxGeocode: 25 }, unreadSums, unreadNote, readSum, moneyMarks, mixedCurrencies, mixedNote);
// takeRows then uploadHtml, on rows as the card reads them from a file
const load = (header, rows) => { S.upload = {}; card.takeRows([header, ...rows], "file.csv"); return { upload: S.upload, page: card.uploadHtml() }; };

// ---- 1. the worked example
const HEADER = cols("PortNumber,AccNumber,LocNumber,LocName,CountryCode,Latitude,Longitude,StreetAddress,PostalCode,City,OccupancyCode,ConstructionCode,BuildingTIV,OtherTIV,ContentsTIV,BITIV,LocCurrency");
const ROWS = [
  "1,A1,1,Houston plant,US,29.7355,-95.2700,Ship Channel,,Houston,1154,5000,140000000,0,30000000,90000000,USD",
  "1,A1,2,Rotterdam depot,NL,51.9520,4.0450,Maasvlakte,,Rotterdam,1122,5000,22000000,0,5000000,0,USD",
].map(cols);
const AFTER = { ref: 2, name: 3, country: 4, latitude: 5, longitude: 6, address: 7, city: 9, oed_occupancy: 10, value: 12, currency: 16 };

// ---- 2. the header of Oasis's PiWind example location file (no LocName)
const PIWIND = cols("PortNumber,AccNumber,LocNumber,IsTenant,BuildingID,CountryCode,Latitude,Longitude,StreetAddress,PostalCode,OccupancyCode,ConstructionCode,LocPerilsCovered,BuildingTIV,OtherTIV,ContentsTIV,BITIV,LocCurrency,OEDVersion");
const PIWIND_MAP = { ref: 2, country: 5, latitude: 6, longitude: 7, address: 8, oed_occupancy: 10, value: 13, currency: 17 };

// ---- 3. headers that must keep their mapping (and the new names that only fill gaps)
const FULL = { ref: 0, name: 1, address: 2, city: 3, country: 4, latitude: 5, longitude: 6, type: 7, value: 8, revenue: 9 };
const firstLine = (p) => cols(read(p).replace(/^\uFEFF/, "").split(/\r?\n/)[0]);
const KEEP = [
  ["samples/sample-portfolio.csv", firstLine("../../samples/sample-portfolio.csv"), FULL],
  ["public/template.csv", firstLine("../../public/template.csv"), FULL],
  ["samples/sample-with-addresses.csv", firstLine("../../samples/sample-with-addresses.csv"), { name: 0, address: 1, city: 2, country: 3, type: 4 }],
  ["loose latitude and longitude", ["Asset ID", "Property", "Site Latitude", "Site Longitude"], { ref: 0, name: 1, latitude: 2, longitude: 3 }],
  ["TIV beside BuildingTIV", ["Name", "Lat", "Lon", "BuildingTIV", "TIV"], { name: 0, latitude: 1, longitude: 2, value: 4 }],
  ["a loose name beside LocName", ["Account Name", "LocName", "Lat", "Lon"], { name: 0, latitude: 2, longitude: 3 }],
  ["Country beside CountryCode", ["Name", "CountryCode", "Country"], { name: 0, country: 2 }],
  ["ID beside LocNumber", ["Name", "LocNumber", "ID"], { name: 0, ref: 2 }],
  ["Type beside OccupancyCode", ["Name", "OccupancyCode", "Type"], { name: 0, type: 2 }],
  ["OED columns that are not read", ["AccNumber", "PortNumber", "OtherTIV", "ContentsTIV", "BITIV", "OrgOccupancyCode", "ConstructionCode", "PostalCode"], {}],
];

// ---- 1 to 4. both copies give the expected map, and agree field by field
for (const [what, header, want] of [["the worked example", HEADER, AFTER], ["PiWind", PIWIND, PIWIND_MAP], ...KEEP]) {
  const mod = sorted(mapHeaders(header)), own = sorted(card.mapHeaders(header));
  eq(mod, sorted(want), `c157 input.js: ${what}`);
  eq(own, sorted(want), `c157 card: ${what}`);
  eq(own, mod, `c157: the two mappers agree on ${what}`);
}

// ---- 5. the card's rows, then cleanAssets, give the assets of the worked example
const example = load(HEADER, ROWS);
eq(cleanAssets(example.upload.rows).assets, [
  { ref: "1", name: "Houston plant", address: "Ship Channel", city: "Houston", country: "US", latitude: "29.7355", longitude: "-95.2700", type: "Industrial (OED 1154)", value: 140000000, revenue: null, value_currency: "USD" },
  { ref: "2", name: "Rotterdam depot", address: "Maasvlakte", city: "Rotterdam", country: "NL", latitude: "51.9520", longitude: "4.0450", type: "Warehouse (OED 1122)", value: 22000000, revenue: null, value_currency: "USD" },
], "c157: the worked example's two rows as the card sends them");

// ---- 6. no building sum insured, no value
eq(cleanAssets(load(["LocName", "Latitude", "Longitude", "BuildingTIV"], [["A", "1", "2", "0"], ["B", "1", "2", ""]]).upload.rows).assets.map((a) => a.value), [null, null], "c157: a BuildingTIV of 0 or blank gives no value");

// ---- 7. what the upload box says
const REPEATED = "A location on more than one row is counted once for each row.";
const ADD_REVENUE = "To put downtime in money, add a revenue column.";
const TIV_LINE = `<p class="hint">Value is the building sum insured (BuildingTIV). OtherTIV, ContentsTIV and BITIV are not used, so money figures leave out contents and business interruption. ${REPEATED} ${ADD_REVENUE}</p>`;
const CODE_LINE = '<p class="hint">Type comes from OccupancyCode. A code with no matching class is screened as an office and marked \'type not recognised\'.</p>';
ok(example.page.includes(TIV_LINE), "c157 card: the line that says which sum insured is used");
ok(example.page.includes(REPEATED) && example.page.includes(ADD_REVENUE), "c157 card: repeated rows are counted, and with no revenue column one is suggested");
const withRevenue = load([...HEADER, "revenue"], ROWS.map((r) => [...r, "5000000"]));
ok(withRevenue.page.includes("revenue ← revenue") && withRevenue.page.includes(REPEATED) && !withRevenue.page.includes(ADD_REVENUE) &&
  withRevenue.page.includes("business interruption. " + REPEATED + "</p>"), "c157 card: with a revenue column none is asked for");
ok(example.page.includes(CODE_LINE), "c157 card: the line that says the type comes from OccupancyCode");
for (const tag of ["name ← LocName", "country ← CountryCode", "type ← OccupancyCode", "value ← BuildingTIV", "ref ← LocNumber"]) ok(example.page.includes(`<span class="maptag">${tag}</span>`), `c157 card: "Columns used" shows ${tag}`);
ok(!example.page.includes("oed_occupancy"), "c157 card: the field's own name is not shown");
ok(example.page.includes("are recognised. Open Exposure Data (OED) location files are read too."), "c157 card: the hint under the drop box names OED");
const lines = read("../../samples/sample-portfolio.csv").trim().split(/\r?\n/).map(cols);
const plain = load(lines[0], lines.slice(1));
ok(plain.page.includes("value ← value") && !plain.page.includes("building sum insured") && !plain.page.includes("Type comes from OccupancyCode"), "c157 card: neither line for the sample portfolio");

// ---- 8. the code table, held on its own (the spec's table written out again, so a slip in OED_CLASS is caught)
const TABLE = {
  Hotel: [1053, 1115, 1116],
  "Data centre": [2306],
  Warehouse: [1102, 1122],
  "Care home": [1107],
  Residential: [1050, 1051, 1052, 1054, 1055, 1056, 1057, 1058, 1070, 1071, 1072, 1073],
  Industrial: [
    1150, 1151, 1152, 1153, 1154, 1155, 1156, 1157, 1158, 1159,
    1300, 1301, 1302, 1303, 1305,
    2000, 2050, 2051, 2052, 2053, 2054, 2055, 2056, 2057, 2058,
    2100, 2101, 2102, 2103, 2104, 2105, 2106, 2107, 2108, 2109, 2110, 2111,
    2150, 2151, 2152, 2153, 2154,
    2200, 2201, 2202, 2203, 2204, 2205, 2206, 2207, 2208,
    2250, 2251, 2252, 2253,
    2300, 2301, 2302, 2303, 2304, 2305,
    2350, 2351, 2352,
    2400, 2401, 2402, 2403, 2404,
    2450, 2460, 2461, 2500, 2505, 2510, 2515, 2520, 2521, 2530, 2541, 2542, 2543, 2550, 2560, 2600, 2610, 2611, 2612, 2613,
    2760, 2780,
  ],
  Agricultural: [1351, 1352, 1360, 1370, 2155, 2700],
  Retail: [1101],
  Hospital: [1106],
  Clinic: [1105],
  Office: [1100, 1104, 1125, 1210],
};
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const LEFT_OUT = [
  1000,
  1103, ...range(1108, 1114), ...range(1117, 1121), 1123, 1124,
  1200, 1201, ...range(1211, 1215), 1220, 1230, 1231,
  ...range(1250, 1256), 1260, 1304, 1350, 1353,
  ...range(1400, 1412),
  2470, 2531, 2620, 2650, 2651, 2750, 2770,
  ...range(3000, 3036),
];
const spread = (s) => s.split(" ").flatMap((p) => { const [a, b = a] = p.split("-").map(Number); return range(a, b); });
eq(Object.fromEntries(Object.entries(OED_CLASS).map(([word, s]) => [word, spread(s)])), TABLE, "c157: OED_CLASS is the spec's table, code for code");
const mapped = Object.values(TABLE).flat();
eq([mapped.length, new Set(mapped).size, LEFT_OUT.length, new Set([...mapped, ...LEFT_OUT]).size], [123, 123, 94, 217], "c157: 123 codes mapped and 94 left out, none twice");
eq(Object.values(TABLE).map((l) => l.length), [3, 1, 2, 1, 12, 91, 6, 1, 1, 1, 4], "c157: the number of codes in each class");

// ---- 9. every mapped code gives its class; every left-out code is the assumed office, not recognised
const KEY = { Hotel: "hotel", "Data centre": "data_centre", Warehouse: "warehouse", "Care home": "care_home", Residential: "residential", Industrial: "industrial",
  Agricultural: "agricultural", Retail: "retail", Hospital: "hospital", Clinic: "healthcare", Office: "office" };
const wrong = Object.entries(TABLE).flatMap(([word, codes]) => codes.filter((c) => oedType(c) !== `${word} (OED ${c})` || assetClass(oedType(c)).key !== KEY[word]));
eq(wrong, [], "c157: each mapped code gives its class word, and assetClass finds that class");
const UNKNOWN = "Office (assumed: type not recognised)";
eq(LEFT_OUT.filter((c) => oedType(c) !== `OED occupancy code ${c}` || assetClass(oedType(c)).label !== UNKNOWN), [], "c157: each of the 94 codes left out is screened as type not recognised");

// ---- 10. codes that are unknown, empty, not numbers, written with .0, or far too long
for (const c of ["1000", "1113", "1231", "1405", "3000", "9999", "344", "ABC"]) eq(assetClass(oedType(c)).label, UNKNOWN, `c157: code ${c}`);
eq([oedType("344"), oedType("ABC"), oedType("1122.5"), oedType("-1122")], ["OED occupancy code 344", "OED occupancy code not read", "OED occupancy code not read", "OED occupancy code not read"], "c157: the texts for codes that are not in the table or not whole numbers");
eq([oedType(""), oedType("  "), oedType(null), oedType(undefined)], [null, null, null, null], "c157: an empty code gives no type");
eq(assetClass(oedType("")).label, "Office (assumed: no type given)", "c157: an empty code is the assumed office, no type given");
eq([oedType("1122.0"), oedType(" 1122 "), oedType(1122)], ["Warehouse (OED 1122)", "Warehouse (OED 1122)", "Warehouse (OED 1122)"], "c157: a trailing .0 and spaces are dropped");
const long = "1".repeat(500);
eq([oedType(long).length, assetClass(oedType(long)).label, cleanAssets([{ name: "A", oed_occupancy: long }]).assets[0].type.length], [60, UNKNOWN, 60], "c157: a very long code is clipped to 60 characters, as a type is");

// ---- 11. a type column wins for the whole file
const typed = load(["LocName", "Latitude", "Longitude", "OccupancyCode", "Type"], [["A", "1", "2", "1154", "Retail"], ["B", "1", "2", "1154", ""]]);
eq(cleanAssets(typed.upload.rows).assets.map((a) => a.type), ["Retail", null], "c157: with a Type column the code is not used, even where the type is blank");
ok(!typed.page.includes("Type comes from OccupancyCode") && !typed.page.includes("type ← OccupancyCode"), "c157 card: with a Type column nothing says the code is used");

// ---- 12. the stored type keeps its class when a download sends it back
const first = buildResult(await screenPortfolio(cleanAssets(example.upload.rows).assets.slice(0, 1), fakeEnv(), {}), "2026-12-24").full.assets[0];
const again = (await screenPortfolio([{ ref: first.ref, name: first.name, country: first.country, type: first.type, value: first.value, latitude: first.location.latitude, longitude: first.location.longitude }], fakeEnv(), {})).assets[0];
eq([first.type, first.class.key, again.type, again.ctx.cls.key], ["Industrial (OED 1154)", "industrial", "Industrial (OED 1154)", "industrial"], "c157: sent back as a download does, the asset keeps the class industrial");
