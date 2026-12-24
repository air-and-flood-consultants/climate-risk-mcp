// c168: points in the open sea are refused. The rule: no climate tile, or a cell with no country, no population figure and no
// drought index (SPEI-12) value. Coordinates are from Wikidata unless the line says otherwise (spec c168, "Named points").
import { PDFDocument, StandardFonts } from "pdf-lib";
import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import { atSea, screenPortfolio, buildResult } from "../../src/screen.js";
import { Reader, GRIDS } from "../../src/grids.js";
import { reportText } from "../../src/text.js";
import { toCsv, toXlsx } from "../../src/exports.js";
import { buildPdf } from "../../src/report.js";
import { buildZip } from "../../src/zipexport.js";
import { REPORT, LINKS } from "../../src/config.js";
import { fakeEnv } from "../env.mjs";
import { ok, eq, sample } from "./check.mjs";

const SEA = "Check the coordinates (swapped, or a minus sign missing?): this point is at sea, or on an island too small for the climate data, so it couldn't be scored.";

// ---------------------------------------------------------------- the rule on made-up cells
const cell = (tas_hist, country, popd, spei_hist) => ({ tas_hist, country, popd, spei_hist });
eq([atSea(cell(null, 5, 3, 0.1)), atSea(cell(10, null, null, null))], [true, true], "c168 atSea: no tile, or a tile cell with none of the three signs");
eq([atSea(cell(10, 5, null, null)), atSea(cell(10, null, 3, null)), atSea(cell(10, null, null, -0.1)), atSea(cell(10, 5, 3, 0.1))], [false, false, false, false],
  "c168 atSea: a country, a population figure or a drought value alone is land, as are all three");
eq([atSea(cell(10, null, 0, null)), atSea(cell(10, null, null, 0))], [false, false], "c168 atSea: a population of 0 and a drought index of 0 are values, not nulls");

// ---------------------------------------------------------------- named points
const env = fakeEnv();
const { run: sampled, rows: sampleRows } = await sample();
const reader = new Reader(env);
const hasTile = async ([, lat, lon]) => {
  const { r, c } = Reader.cell(GRIDS.clim, lat, lon);
  return !!(await reader.tile("clim", Math.floor(r / GRIDS.clim.tile), Math.floor(c / GRIDS.clim.tile)));
};
const screen = async (points) => (await screenPortfolio(points.map(([name, latitude, longitude]) => ({ name, latitude, longitude })), env, {})).assets;
const refused = (a) => a.problem === SEA && !a.location && !a.scores;
const scored = (a) => !a.problem && !!a.location && !!a.scores;

const OPEN_SEA = [["North of Hawaii", 28.75, -154.75], ["Middle of the North Sea", 56, 3], ["Arctic Ocean", 85, 0]];
for (const p of OPEN_SEA) ok(await hasTile(p), `c168: ${p[0]} is on a climate tile, so the new rule is what refuses it`);
eq((await screen([...OPEN_SEA, ["Mid Atlantic", 30, -40]])).map(refused), [true, true, true, true], "c168: open sea is refused: a problem, no location, no scores");

eq([sampled.assets.length, sampled.assets.every(scored)], [12, true], "c168: the 12 sample assets are scored");
const testPts = JSON.parse(readFileSync(new URL("../points.json", import.meta.url), "utf8"))
  .filter(([lat, lon]) => !(lat === 30 && lon === -40) && !(lat === 89.9 && lon === 0)).map(([lat, lon]) => [`test point ${lat}, ${lon}`, lat, lon]);
eq(testPts.length, 9, "c168: 9 of the 11 test points are on land or coast");
const ALWAYS = [...testPts,
  ["Heligoland", 54.1825, 7.8853], ["Fair Isle", 59.53, -1.63], ["Port of Felixstowe", 51.9542, 1.3102], ["Port of Rotterdam", 51.885, 4.2867],
  ["Cuxhaven", 53.8667, 8.7], ["Canvey Island", 51.525, 0.5725], ["Key West", 24.5548, -81.8021]];
const missingTiles = [];
for (const p of ALWAYS) if (!(await hasTile(p))) missingTiles.push(p[0]);
eq(missingTiles, [], "c168: the points GitHub's test run also has tiles for");
eq((await screen(ALWAYS)).filter((a) => !scored(a)).map((a) => a.name), [], "c168: test points, harbours, estuaries and the three islands near the sample are scored");

// Small islands and the rest of group 2, where the run has the tile (GitHub's test tiles do not hold these). Kumejima, Yonaguni
// and Miyakojima are benchmark cases' points.
const WHERE_PRESENT = [
  ["Funafuti", -8.5048, 179.1174], ["Male", 4.175, 73.5083], ["Adamstown", -25.0667, -130.1], ["Edinburgh of the Seven Seas", -37.0673, -12.31],
  ["Georgetown, Ascension", -7.9286, -14.4117], ["Jamestown, Saint Helena", -15.9251, -5.7179], ["Hanga Roa", -27.1492, -109.4323], ["Hamilton, Bermuda", 32.295, -64.7831],
  ["Kumejima", 26.3367, 126.8033], ["Yonaguni", 24.4667, 123.01], ["Miyakojima", 24.7933, 125.2783],
  ["Kingston, Norfolk Island", -29.05, 167.9667], ["Lord Howe Island", -31.55, 159.0833], ["Alofi", -19.056, -169.921], ["Yaren", -0.5477, 166.9209],
  ["Avarua", -21.207, -159.771], ["Kiritimati", 1.85, -157.4], ["Flying Fish Cove", -10.4217, 105.6781], ["Port Mathurin", -19.6833, 63.4211],
  ["Fernando de Noronha", -3.855, -32.425], ["San Juan Bautista", -33.6389, -78.8317], ["Puerto Ayora", -0.7444, -90.3139], ["Corvo", 39.6975, -31.1053],
  ["Saint-Pierre", 46.7778, -56.1778], ["Waitangi", -43.951, -176.561], ["Grimsey", 66.5465, -18.005],
  ["Kansai International Airport", 34.4306, 135.2303], ["Palm Jumeirah", 25.1172, 55.1344]];
const present = [], skipped = [];
for (const p of WHERE_PRESENT) ((await hasTile(p)) ? present : skipped).push(p);
if (present.length) eq((await screen(present)).filter((a) => !scored(a)).map((a) => a.name), [], "c168: small islands, Hanga Roa included, and reclaimed land are scored");
if (skipped.length) console.log(`     c168: not checked, no climate tile in this run: ${skipped.map((p) => p[0]).join("; ")}`);

// ---------------------------------------------------------------- what a user sees
const P01 = sampleRows[0];
{
  const res = buildResult(await screenPortfolio([P01, { name: "North Sea", latitude: 56, longitude: 3, value: 22000000 }], env, {}), "2026-12-23");
  eq([res.full.summary.located, res.full.summary.assets, res.full.summary.total_value], [1, 2, 85000000], "c168: an asset at sea is left out of the count and the total value");
  ok(res.text.includes(`Not located: North Sea (${SEA} Coordinates read: latitude 56, longitude 3.).`), "c168: the summary names the asset at sea and gives the reason");
}
const swapped = ["P01 with its columns swapped", +P01.longitude, +P01.latitude];
if (await hasTile(swapped)) ok(refused((await screen([swapped]))[0]), "c168: London with latitude and longitude swapped (Indian Ocean) is refused");
else console.log("     c168: not checked, no climate tile in this run: P01 with its columns swapped");

// every row wrong: nothing is located and every output is still made
{
  const rows = OPEN_SEA.map(([name, latitude, longitude], i) => ({ name, latitude, longitude, value: [85000000, 22000000, 1000000][i] }));
  const res = buildResult(await screenPortfolio(rows, env, {}), "2026-12-23"), full = res.full;
  eq([full.summary.located, full.summary.assets, full.summary.total_value, full.assets.map((a) => a.problem)], [0, 3, null, [SEA, SEA, SEA]], "c168 every row wrong: 0 located of 3, three problems, no total value");
  eq(full.assets.map((a) => [a.location, a.overall, a.scores, a.risk]), Array(3).fill([null, null, null, null]), "c168 every row wrong: no location, overall, scores or risk");
  const times = (s) => String(s).split(SEA).length - 1;
  eq([times(res.text), times(reportText(full)), times(toCsv(full, LINKS.exportFooter))], [3, 3, 3], "c168 every row wrong: the summary, the report and the CSV give the reason for each");
  const info = { reportId: "TESTTESTTESTTEST", info: REPORT };
  ok((await toXlsx(full, LINKS.exportFooter)).length > 0, "c168 every row wrong: the Excel workbook is made");
  ok((await buildPdf({ result: full, image: null, ...info, footerUrl: LINKS.pdfFooter })).length > 0, "c168 every row wrong: the PDF summary is made");
  const z = await buildZip({ result: full, reader: new Reader(env), image: null, ...info, links: LINKS });
  eq([z.missing, z.left_out, z.included.length, z.included.filter((p) => p.startsWith("report/")).length, z.included.filter((p) => p.startsWith("charts/")).length, ["maps/index.csv", "README.txt"].filter((p) => z.included.includes(p)).length],
    [[], [], 12, 3, 7, 2], "c168 every row wrong: the ZIP holds the 3 report files, 7 charts, the index and the README, with nothing missing or left out");
  // the README out of the ZIP, by its local headers (src/exports.js writes the sizes there)
  const bytes = Buffer.from(z.bytes);
  let readme = "";
  for (let at = 0; bytes.readUInt32LE(at) === 0x04034b50;) {
    const method = bytes.readUInt16LE(at + 8), size = bytes.readUInt32LE(at + 18), n = bytes.readUInt16LE(at + 26), x = bytes.readUInt16LE(at + 28);
    const data = bytes.subarray(at + 30 + n + x, at + 30 + n + x + size);
    if (bytes.subarray(at + 30, at + 30 + n).toString("utf8").endsWith("/README.txt")) readme = (method ? inflateRawSync(data) : data).toString("utf8");
    at += 30 + n + x + size;
  }
  eq(OPEN_SEA.filter(([name], i) => !readme.includes(`\r\n0${i + 1} ${name}: not located\r\n`)), [], "c168 every row wrong: the ZIP's README names the three as not located");
}

// the PDF summary prints the reason on one line (src/report.js): 567.89 pt is the space it has
{
  const font = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica);
  const width = font.widthOfTextAtSize(`Not scored: ${SEA}`, 7.5);
  ok(width <= 567.89, `c168: the reason fits the PDF summary's line (${width.toFixed(1)} of 567.89 pt)`);
}
