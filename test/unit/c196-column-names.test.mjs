// c196: a type column headed Activity, Occupancy type, Building type, Line of business or Occupancy is read where no other
// column gives the type and its cells are words, and the upload box and the result name the columns that were not read.
// The module's mapper (src/input.js) and the card's own copy (src/app.html) are both run, and must agree.
// Spec: Climate/specs/c196 (Test plan 1 to 11), with the orchestrator's conditions of 25 December 2026.
import { readFileSync } from "node:fs";
import { mapHeaders, cleanAssets, ALIASES, OED_ALIASES, LATE_TYPES } from "../../src/input.js";
import { assetClass } from "../../src/impacts.js";
import { locateAll, NOMINATIM } from "../../src/geocode.js";
import { screenPortfolio } from "../../src/screen.js";
import { unreadSums, unreadNote, readSum, moneyMarks, mixedCurrencies, mixedNote } from "../../src/sums.js";
import cardHtml from "../../src/app.generated.js";
import { fakeEnv } from "../env.mjs";
import { ok, eq, sample } from "./check.mjs";

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const cols = (line) => line.split(",");
const sorted = (map) => Object.fromEntries(Object.keys(map).sort().map((k) => [k, map[k]]));

// ---- the card's functions, cut out of src/app.html and run
const html = read("src/app.html");
const cut = (name) => (html.match(new RegExp(`^  function ${name}\\([^]*?^  \\}$`, "m")) || [""])[0];
const piece = (html.match(/^  var ALIASES = [^]*?^  function takeRows\([^]*?^  \}$/m) || [""])[0];
const [uploadSrc, screenSrc, summarySrc, exportSrc, actionsSrc] = ["uploadHtml", "screenUpload", "summaryHtml", "exportAs", "actionsHtml"].map(cut);
ok([piece, uploadSrc, screenSrc, summarySrc, exportSrc, actionsSrc].every((s) => s.length > 300), "c196: the card's functions were found in app.html");
const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const CFG = { maxAssets: 250, maxGeocode: 25 };
const S = { upload: {} };
const card = new Function("S", "render", "esc", "CFG", "unreadSums", "unreadNote", "readSum", "moneyMarks", "mixedCurrencies", "mixedNote", `${piece}\n${uploadSrc}\nreturn { mapHeaders: mapHeaders, takeRows: takeRows, uploadHtml: uploadHtml };`)(
  S, () => {}, esc, CFG, unreadSums, unreadNote, readSum, moneyMarks, mixedCurrencies, mixedNote);
const load = (header, rows) => { S.upload = {}; card.takeRows([header, ...rows], "file.csv"); return { upload: S.upload, page: card.uploadHtml() }; };
// The same headers and rows through both copies: the module's map, the card's map and what the card passed over
const both = (header, rows) => {
  const passed = [], own = sorted(card.mapHeaders(header, rows, passed));
  return { mod: sorted(mapHeaders(header, rows)), own, passed };
};
const expect = (header, rows, want, what) => {
  const got = both(header, rows);
  eq([got.mod, got.own], [sorted(want), sorted(want)], `c196 ${what} (input.js, card)`);
  return got;
};

// ---------------- 1: the worked example headed with each name, and the address headers that stay unread
const HOUSTON = ["Houston plant", "29.7355", "-95.2700", "140000000", "Manufacturing"];
const TYPE_HEADERS = ["Occupancy type", "Activity", "Building type", "Line of business", "Occupancy", "building_type", "Line-of-business"];
for (const h of TYPE_HEADERS) {
  const header = ["Name", "Latitude", "Longitude", "Value", h];
  expect(header, [HOUSTON], { name: 0, latitude: 1, longitude: 2, value: 3, type: 4 }, `worked example, ${h}`);
  const { upload, page } = load(header, [HOUSTON]);
  const a = cleanAssets(upload.rows).assets[0];
  eq([a.type, assetClass(a.type).label], ["Manufacturing", "Industrial"], `c196: ${h} gives the type and its class`);
  ok(page.includes(`<span class="maptag">type ← ${h}</span>`) && !page.includes("Columns not read") && !page.includes("No type column was read"), `c196 card: "Columns used" shows ${h}, and nothing says a column was not read`);
}
const houston = load(["Name", "Latitude", "Longitude", "Value", "Activity"], [HOUSTON]);
eq((await screenPortfolio(cleanAssets(houston.upload.rows).assets, fakeEnv(), {})).assets[0].ctx.cls.key, "industrial", "c196: the worked example is screened as industrial");

// the search the server sends, with OpenStreetMap stubbed
const realFetch = globalThis.fetch, gap = NOMINATIM.gapMs, searched = [];
globalThis.fetch = async (url) => {
  const u = new URL(String(url));
  searched.push([u.searchParams.get("q"), u.searchParams.get("countrycodes")]);
  const london = { lat: "51.5074", lon: "-0.1278", addresstype: "city", type: "city", category: "place", place_rank: 16, importance: 0.9, name: "London",
    display_name: "London, England, United Kingdom", address: { city: "London", country_code: "gb" }, boundingbox: ["51.28", "51.69", "-0.51", "0.33"] };
  return new Response(JSON.stringify([london]), { headers: { "content-type": "application/json" } });
};
NOMINATIM.gapMs = 0;
try {
  for (const [h, cell] of [["Postal code", "E14 5AB"], ["Post code", "E14 5AB"], ["Street 1", "1 Canada Square"], ["Street1", "1 Canada Square"]]) {
    const header = ["Name", "City", "Country", h], row = ["Canary Wharf office", "London", "United Kingdom", cell];
    expect(header, [row], { name: 0, city: 1, country: 2 }, `address header ${h}`);
    const { upload, page } = load(header, [row]);
    const a = cleanAssets(upload.rows).assets[0];
    searched.length = 0;
    await locateAll([{ ...a }]);
    eq([a.address, searched, upload.notRead], [null, [["London", "gb"]], `Columns not read: ${h}.`], `c196: ${h} is not read, the search is the town, and the column is named`);
    ok(page.includes(`Columns not read: ${h}.</p>`), `c196 card: the upload box names ${h}`);
  }
} finally {
  globalThis.fetch = realFetch;
  NOMINATIM.gapMs = gap;
}

// ---------------- 2: the two copies hold the same lists, order included
const literal = (name) => new Function(`return ${(html.match(new RegExp(`var ${name} = ([\\[{][^]*?[\\]}]);$`, "m")) || [])[1]};`)();
eq([literal("ALIASES"), literal("OED_ALIASES"), literal("LATE_TYPES")], [ALIASES, OED_ALIASES, LATE_TYPES], "c196: ALIASES, OED_ALIASES and LATE_TYPES are the same in app.html and input.js");
eq(LATE_TYPES, ["activity", "occupancy type", "building type", "line of business", "occupancy"], "c196: the names, in the orchestrator's order");
ok(cardHtml.includes(`var LATE_TYPES = ${JSON.stringify(LATE_TYPES).replace(/,/g, ", ")};`) && cardHtml.includes("res.structured.columns_not_read = notRead"),
  "c196: src/app.generated.js holds the new mapper and the result's line (run build:widget)");

// ---------------- 3: which columns hold words. [cells, taken as the type]
const WORDS = [
  [["95%", "100%", "87.5%"], false],
  [["95 pct", "90pc", "100 per cent"], false],
  [["50 percent", "12 pc", "PCT 40"], false],
  [["0.95", "1", "Vacant"], false],
  [["Office", "Warehouse", "n/a", ""], true],
  [["Office", "95%"], false],
  [["PC assembly"], true],
  [["1154", "1122"], false],
  [["", "  "], false],
  [["Office 60%, Retail 40%"], false],
  [["12 Mar 2026"], true],
  [["Occupied", "Yes", "TRUE"], true],
];
for (const [cells, taken] of WORDS) {
  const rows = cells.map((c) => ["A", c]);
  const got = expect(["Name", "Occupancy"], rows, taken ? { name: 0, type: 1 } : { name: 0 }, `words rule, ${JSON.stringify(cells)}`);
  eq(got.passed, taken || cells.every((c) => !c.trim()) ? [] : [1], `c196 card: passed over, ${JSON.stringify(cells)}`);
}

// ---------------- 4: the order
const at = (header, row, type, what) => expect(header, [row], { name: 0, type }, what);
at(["Name", "Occupancy", "Activity"], ["Unit 1", "Occupied", "Manufacturing"], 2, "Activity before Occupancy");
at(["Name", "Occupancy type", "Activity"], ["Unit 1", "Investment property", "Manufacturing"], 2, "Activity before Occupancy type");
at(["Name", "Building type", "Occupancy type"], ["Unit 1", "Steel frame", "Warehouse"], 2, "Occupancy type before Building type");
at(["Name", "Line of business", "Building type"], ["Unit 1", "Energy", "Office"], 2, "Building type before Line of business");
at(["Name", "Occupancy", "Line of business"], ["Unit 1", "Occupied", "Retail"], 2, "Line of business before Occupancy");
at(["Name", "Building type", "Occupancy"], ["Unit 1", "40%", "Warehouse"], 2, "a column that fails is passed over and the search goes on");
at(["Name", "Activity", "Activity"], ["Unit 1", "40%", "Warehouse"], 2, "of two columns with a name, the one that holds words");
at(["Name", "Activity", "Activity"], ["Unit 1", "Retail", "Warehouse"], 1, "of two columns that hold words, the left one");

// ---------------- 5: nothing main reads is displaced
at(["Name", "Activity", "Type"], ["A", "Manufacturing", "Retail"], 2, "Type beside Activity");
at(["Name", "Occupancy", "Use"], ["A", "Manufacturing", "Retail"], 2, "Use beside Occupancy");
at(["Name", "Type", "Activity"], ["A", "", "Manufacturing"], 1, "a blank Type column still wins");
expect(["Name", "Activity", "OccupancyCode"], [["A", "Manufacturing", "1154"]], { name: 0, oed_occupancy: 2 }, "OccupancyCode beside Activity");
let one;
try { one = [mapHeaders(["Name", "Activity"]), card.mapHeaders(["Name", "Activity"])]; } catch (e) { one = e.message; }
eq(one, [{ name: 0 }, { name: 0 }], "c196: with one argument neither copy takes a new name, and neither throws");

// ---------------- 6: the samples and the template load as before, with no new line
const FULL = { ref: 0, name: 1, address: 2, city: 3, country: 4, latitude: 5, longitude: 6, type: 7, value: 8, revenue: 9 };
for (const [file, want] of [["samples/sample-portfolio.csv", FULL], ["public/template.csv", FULL], ["samples/sample-with-addresses.csv", { name: 0, address: 1, city: 2, country: 3, type: 4 }]]) {
  const lines = read(file).replace(/^\uFEFF/, "").trim().split(/\r?\n/).map(cols);
  const { upload, page } = load(lines[0], lines.slice(1));
  eq(sorted(upload.map), sorted(want), `c196: ${file} maps as before`);
  ok(upload.notRead === "" && !page.includes("Columns not read") && !page.includes("No type column was read") && !page.includes("its value is added each time"), `c196 card: no new line for ${file}`);
}

// ---------------- 7: "Columns not read"
const hint = (text) => `<p class="hint" style="overflow-wrap:anywhere">${text}</p>`;
const extra = (names, cells = names.map(() => "z")) => load(["Name", "Lat", "Lon", ...names], [["x", "1", "2", ...cells]]);
const LETTERS = "ABCDEFGHIJK".split("");
for (const [n, text] of [[1, "Columns not read: A."], [2, "Columns not read: A, B."], [8, "Columns not read: A, B, C, D, E, F, G, H."], [11, "Columns not read: A, B, C, D, E, F, G, H and 3 more."]]) {
  const { upload, page } = extra(LETTERS.slice(0, n));
  eq(upload.notRead, text, `c196: the text for ${n} unread columns`);
  ok(page.includes(hint(text)), `c196 card: the line for ${n} unread columns`);
}
for (const [what, got] of [["an empty column", extra(["Empty"], [""])], ["a blank header", extra([""], ["stuff"])]]) {
  ok(got.upload.notRead === "" && !got.page.includes("Columns not read"), `c196 card: nothing is named for ${what}`);
}
eq(extra(["X".repeat(50)]).upload.notRead, `Columns not read: ${"X".repeat(40)}.`, "c196: a header is cut to 40 characters");
const tagged = extra(["<b>x</b>"]);
ok(tagged.page.includes("Columns not read: &lt;b&gt;x&lt;/b&gt;.") && !tagged.page.includes("<b>x</b>"), "c196 card: a header with a tag in it is shown escaped");

// ---------------- 8: the line when no type column was read
const NO_TYPE = "No type column was read, so every asset is screened as an office. ";
const PASSED = "Passed over, because no more than half of the filled cells are words without a percentage: ";
ok(load(["Name", "Lat", "Lon"], [["x", "1", "2"]]).page.includes(hint(NO_TYPE + "Add a type column to change this.")), "c196 card: the line for a file of names and coordinates");
ok(extra(["Occupancy"], [""]).page.includes(hint(NO_TYPE + "Add a type column to change this.")), "c196 card: the same for an Occupancy column with no filled cell");
const shares = extra(["Occupancy"], ["95%"]);
ok(shares.page.includes(hint(NO_TYPE + PASSED + "Occupancy.")) && shares.page.includes(hint("Columns not read: Occupancy.")) && !shares.page.includes("type ← "),
  "c196 card: an Occupancy column of percentages is passed over and named");
ok(extra(["Occupancy", "Building_Type"], ["95%", "3"]).page.includes(hint(NO_TYPE + PASSED + "Occupancy, Building_Type.")), "c196 card: two columns passed over are named in file order, as typed");
for (const [what, header, cell] of [["a type", "Type", "Retail"], ["an OccupancyCode", "OccupancyCode", "1154"], ["an Activity", "Activity", "Retail"]]) {
  ok(!extra([header], [cell]).page.includes("No type column was read"), `c196 card: no line with ${what}`);
}

// ---------------- 9: the repeated row's value, for BuildingTIV only
const AGAIN = '<p class="hint">Where a location is on more than one row, its value is added each time.</p>';
ok(extra(["BuildingTIV"], ["5"]).page.includes(AGAIN), "c196 card: the repeated-row line with BuildingTIV");
ok(!extra(["Value"], ["5"]).page.includes("its value is added each time"), "c196 card: and not with Value");

// ---------------- 10: the result names the columns of the file that was screened
const screened = async (during = () => {}) => {
  let answer;
  const results = [], texts = [];
  const screenUpload = new Function("S", "CFG", "render", "api", "setResult", "host", `${screenSrc}\nreturn screenUpload;`)(
    S, CFG, () => {}, () => new Promise((r) => { answer = r; }), (r) => results.push(r), { modelContext: (t) => texts.push(t) });
  screenUpload();
  during();
  answer({ structured: { assets: [] }, text: "the text" });
  await new Promise((r) => setTimeout(r, 5));
  return { result: results[0], text: texts[0] };
};
extra(["Occupancy"], ["95%"]);
const plainRun = await screened();
eq(plainRun.result, { assets: [], columns_not_read: "Columns not read: Occupancy." }, "c196 card: the result carries the columns not read");
ok(!plainRun.text.includes("Columns not read"), "c196 card: and the text for the assistant does not");
extra(["Activity"], ["Retail"]);
eq((await screened()).result, { assets: [] }, "c196 card: a file with every column read has no key");
extra(["First"]);
eq((await screened(() => { const busy = S.upload.busy; card.takeRows([["Name", "Lat", "Lon", "Second"], ["y", "1", "2", "z"]], "second.csv"); S.upload.busy = busy; })).result.columns_not_read,
  "Columns not read: First.", "c196 card: a second file read before the answer comes does not rename the first one's result");

const { res } = await sample();
const withLine = { ...res.full, columns_not_read: "Columns not read: <b>x</b>." };
const summary = (result) => new Function("S", "esc", "horizon", "hz", "BANDS", "fmtN", "fmtP", "fmtD", `${summarySrc}\nreturn summaryHtml();`)(
  { result, horizon: "ssp245_2050" }, esc, () => ({ label: "h" }), () => ({ label: "z" }), Object.fromEntries([1, 2, 3, 4, 5].map((b) => [b, { colour: "#000", label: "b" }])), String, String, String);
ok(summary(withLine).includes('<p class="hint" style="margin:6px 0 0;overflow-wrap:anywhere">Columns not read: &lt;b&gt;x&lt;/b&gt;.</p></div>') && !summary(withLine).includes("<b>x</b>"),
  "c196 card: the summary box shows the line, escaped, after the legend");
ok(!summary(res.full).includes("Columns not read"), "c196 card: no line in the summary of a result without it");
const posted = [];
for (const fmt of ["csv", "xlsx", "pdf", "zip"]) {
  new Function("S", "renderResult", "captureMap", "api", "host", "MIME", `${exportSrc}\nreturn exportAs;`)({ exp: { busy: null, url: {}, status: "", error: false }, result: withLine },
    () => {}, () => Promise.resolve(null), (path, body) => { posted.push(JSON.stringify(body)); return Promise.resolve({ url: "u", filename: "f" }); }, { download: () => {} }, {})(fmt);
}
await new Promise((r) => setTimeout(r, 5));
eq([posted.length, posted.filter((b) => b.includes("Columns not read") || b.includes("columns_not_read")).length], [4, 0], "c196 card: the downloads are not sent the line");

// ---------------- 11: Moody's 21 activity labels
const MOODYS = {
  Agricultural: ["Agriculture"],
  Office: ["Campus", "Commercial", "Office"],
  "Data centre": ["Data Center"],
  "Warehouse and logistics": ["Freight logistics", "Storage"],
  Hospital: ["Hospital"],
  Hotel: ["Hotel"],
  Industrial: ["Industrial", "Manufacturing", "Power Plant"],
  Residential: ["Residential"],
  Retail: ["Shopping Centre"],
  "Office (assumed: type not recognised)": ["Other", "Assisted Living", "Entertainment Complex", "Laboratory", "Parking", "Restaurant", "School"],
};
eq(Object.values(MOODYS).flat().length, 21, "c196: all 21 labels are checked");
eq(Object.entries(MOODYS).flatMap(([want, labels]) => labels.filter((l) => assetClass(l).label !== want).map((l) => [l, assetClass(l).label, want])), [], "c196: each label gives its class");

// ---------------- the markup c218's demo line looks for (a rider of 25 December 2026)
const actions = new Function("S", "esc", `${actionsSrc}\nreturn actionsHtml();`)({ exp: { busy: null, url: {}, status: "", error: false }, result: { next_steps: [] } }, esc);
eq((actions.match(/^<div class="actions">([^]*?)<\/div>/)?.[1].match(/data-action="export"/g) || []).length, 4, "c196: the four download buttons are still inside <div class=\"actions\">");
ok(/<p class="hint"[^>]*><button [^>]*data-action="template"/.test(houston.page), "c196: the template button is still inside <p class=\"hint\">");
