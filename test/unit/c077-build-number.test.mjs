// c077: every result names the build that made it: the release, and the number of changes listed in src/changes.js since it.
// Spec: Climate/specs/c077 (Test plan 1 to 6, 8, 10 and 11). Its own file (c096). No count of today is written here: every
// expected value is worked out from CHANGES or from the result.
import { readFileSync, readdirSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import { PDFDocument, PDFArray, StandardFonts, decodePDFRawStream } from "pdf-lib";
import { CHANGES, BUILD, buildLabel } from "../../src/changes.js";
import { APP, REPORT, LINKS } from "../../src/config.js";
import { toCsv, toXlsx } from "../../src/exports.js";
import { reportText } from "../../src/text.js";
import { buildPdf, buildHazardPdf, ukDate } from "../../src/report.js";
import { buildZip } from "../../src/zipexport.js";
import { Reader } from "../../src/grids.js";
import { serveDemo } from "../../src/demo.js";
import { ok, eq, sample } from "./check.mjs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

// ---------------------------------------------------------------- the rules that hold the list true
// The id of a heading: the first c123 or #123 inside its last pair of brackets.
const idOf = (heading) => [...heading.matchAll(/\(([^()]*)\)/g)].at(-1)?.[1].match(/c\d{3,}|#\d+/)?.[0] ?? null;

// What is wrong, in words that say what to add and where: ids = the list, changelog = CHANGELOG.md, files = the names in
// test/unit, version = the release.
function faults({ ids, changelog, files, version }) {
  const out = [], since = `## Changes since ${version}`, lines = changelog.split(/\r?\n/);
  if (lines.some((l) => /^#+\s*\[?Unreleased\b/i.test(l))) out.push(`CHANGELOG.md: the heading "Unreleased" is back: move its entries under "${since}"`);
  const heads = lines.filter((l) => l.startsWith("## Changes since"));
  if (heads.length !== 1 || heads[0] !== since) out.push(`CHANGELOG.md needs one heading "${since}" and no other "Changes since": found ${JSON.stringify(heads)}`);
  const first = lines.findIndex((l) => l.startsWith("## "));
  for (const h of lines.slice(0, Math.max(first, 0)).filter((l) => l.startsWith("### "))) out.push(`"${h}" is above the first "## " heading of CHANGELOG.md: move it under "${since}"`);
  const start = lines.indexOf(since), next = lines.findIndex((l, i) => i > start && l.startsWith("## "));
  const section = start < 0 ? [] : lines.slice(start + 1, next < 0 ? lines.length : next);
  const headed = new Set();
  for (const h of section.filter((l) => l.startsWith("### "))) {
    const id = idOf(h);
    if (!id) { out.push(`no id in "${h}": end the heading with its id in brackets, for example (c123) or (#123), and add that id to src/changes.js`); continue; }
    headed.add(id);
    if (!ids.includes(id)) out.push(`add  "${id}",  to src/changes.js: CHANGELOG.md has it under "${since}"`);
  }
  for (const id of new Set(ids)) if (!headed.has(id)) out.push(`"${id}" is in src/changes.js but no heading under "${since}" in CHANGELOG.md has it`);
  for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) out.push(`"${id}" is twice in src/changes.js`);
  const anywhere = new Set(lines.filter((l) => l.startsWith("### ")).map(idOf));   // any release, so a release day passes
  for (const f of files) {
    const id = f.match(/^(c\d{3,})-/)?.[1];
    if (id && !anywhere.has(id)) out.push(`test/unit/${f}: no heading in CHANGELOG.md has ${id}: add the entry`);
  }
  return out;
}

const real = { ids: CHANGES, changelog: read("../../CHANGELOG.md"), files: readdirSync(new URL("./", import.meta.url)).filter((f) => f.endsWith(".test.mjs")), version: APP.version };

// 1. the list is true
eq(faults(real), [], "c077 1: src/changes.js, CHANGELOG.md and the test files agree");
ok(read("../../.gitattributes").split(/\r?\n/).includes("src/changes.js merge=union"), "c077 1: two branches' lines are both kept at a merge");
ok(/^export const CHANGES = \[\n(  "(c\d{3,}|#\d+)",\n)*\];$/m.test(read("../../src/changes.js").replace(/\r/g, "")), "c077 1: one quoted id to a line, and every line ends with a comma");

// 2. the rules catch faults. The copies start from the real files with one entry of the test's own, so that they still hold
// on the day of a release, when the list is empty.
{
  const since = `## Changes since ${APP.version}`, mine = "c999998", head = `### Fixed: an entry of the test (${mine})`;
  const base = { ...real, ids: [...CHANGES, mine], changelog: real.changelog.replace(since, () => `${since}\n\n${head}`) };
  eq(faults(base), [], "c077 2: the copy the others are altered from is true");
  const caught = (over, words, what) => {
    const got = faults({ ...base, ...over });
    ok(got.some((f) => f.includes(words)), `c077 2: ${what}: ${JSON.stringify(got).slice(0, 300)}`);
  };
  caught({ ids: CHANGES }, `add  "${mine}",  to src/changes.js`, "an id missing from the list");
  caught({ ids: [...base.ids, "c999997"] }, `"c999997" is in src/changes.js but no heading`, "an extra id");
  caught({ ids: [...base.ids, mine] }, `"${mine}" is twice`, "an id twice");
  caught({ changelog: base.changelog.replace(head, "### Fixed: a heading with no id (wording only)") }, "no id in", "a heading with no id");
  caught({ files: [...real.files, "c999997-x.test.mjs"] }, "no heading in CHANGELOG.md has c999997", "a test file whose id has no entry");
  caught({ changelog: base.changelog.replace(since, () => `## Unreleased\n\n${since}`) }, `"Unreleased" is back`, `"Unreleased" back as a heading`);
  caught({ changelog: base.changelog.replace(since, "## Unreleased") }, `"Unreleased" is back`, `"Unreleased" in place of the heading`);
  caught({ changelog: `${base.changelog}\n${since}\n` }, "needs one heading", `two "Changes since" headings`);
  caught({ changelog: base.changelog.replace(since, () => `### Fixed: an entry in the wrong place (c999997)\n\n${since}`) }, "is above the first",
    `an entry above "Changes since" whose id is not listed`);
  eq(faults({ ids: [], changelog: base.changelog.replace(since, "## Changes since 9.9.9\n\n## 9.9.9"), files: real.files, version: "9.9.9" }), [],
    "c077 2: just after a release, with the list empty, nothing is wrong");
}

// 3. ids are read as stated
eq(["### Changed: x (wording only, c103, carrying c116)", "### Changed: hospitals (COM6, c007)", "### Added: x (#123)", "### Fixed: (c001) x (v3 maps 1)"].map(idOf),
  ["c103", "c007", "#123", null], "c077 3: the first id in the last pair of brackets");

// ---------------------------------------------------------------- the result
const { env, res } = await sample();
const full = res.full;
eq([full.version, full.build, BUILD], [APP.version, CHANGES.length, CHANGES.length], "c077 4: the result holds the release and the count of the list");
ok(Number.isInteger(full.build) && full.build >= 0, "c077 4: a whole number");
ok(!("build" in res.compact) && !JSON.stringify(res.compact).includes('"build"') && !/\bbuild \d/.test(res.text), "c077 4: the compact result and the short text have no build");
eq([buildLabel({ version: "2.0.0", build: 7 }), buildLabel({ version: "2.0.0", build: 0 }), buildLabel({ version: "2.0.0" })],
  ["version 2.0.0, build 7", "version 2.0.0, build 0", "version 2.0.0"], "c077 4: the build is left out only where the field is missing");

// ---------------------------------------------------------------- every place prints it
const unz = (buf) => {
  const b = Buffer.from(buf), files = {};
  let eo = b.length - 22; while (b.readUInt32LE(eo) !== 0x06054b50) eo--;
  let off = b.readUInt32LE(eo + 16);
  for (let k = 0; k < b.readUInt16LE(eo + 10); k++) {
    const m = b.readUInt16LE(off + 10), cs = b.readUInt32LE(off + 20), nl = b.readUInt16LE(off + 28), lo = b.readUInt32LE(off + 42);
    const name = b.toString("utf8", off + 46, off + 46 + nl);
    const ds = lo + 30 + b.readUInt16LE(lo + 26) + b.readUInt16LE(lo + 28);
    const data = b.subarray(ds, ds + cs);
    files[name] = m === 8 ? inflateRawSync(data) : data;
    off += 46 + nl + b.readUInt16LE(off + 30) + b.readUInt16LE(off + 32);
  }
  return files;
};
// Each page of a PDF as the strings it draws, each with where it starts. The first three of a page are its head: the firm's
// name, the title and the right-hand text.
const pagesOf = async (bytes) => {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((p) => {
    const c = p.node.Contents();
    const streams = c instanceof PDFArray ? c.asArray().map((r) => doc.context.lookup(r)) : [c];
    const body = streams.map((s) => Buffer.from(decodePDFRawStream(s).decode()).toString("latin1")).join("\n");
    return [...body.matchAll(/1 0 0 1 (-?[\d.]+) (-?[\d.]+) Tm\s*<([0-9A-Fa-f]+)>\s*Tj/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]), s: Buffer.from(m[3], "hex").toString("latin1") }));
  });
};
const fonts = await PDFDocument.create();
const font = await fonts.embedFont(StandardFonts.Helvetica), bold = await fonts.embedFont(StandardFonts.HelveticaBold);
const drawnWidth = (s, f, size) => [...s].reduce((t, ch) => t + f.widthOfTextAtSize(ch, size), 0);   // as drawn: no kerning
// Every page's title, and the firm's name above it, end before the right-hand text starts.
const clearHeads = (pages) => pages.every(([firm, title, right], i) => right.x - (title.x + drawnWidth(title.s, bold, i ? 12 : 16)) >= 7.99
  && right.x > firm.x + drawnWidth(firm.s, bold, 7.5));

const INFO = { title: "Climate risk screening", subject: "s", creator: "c" };
const ID = "TESTTESTTESTTEST";
const portfolio = async (r) => pagesOf(await buildPdf({ result: r, image: null, reportId: ID, info: INFO, footerUrl: "https://example" }));
const hazardPdf = async (r, asset) => pagesOf(await buildHazardPdf({ result: r, asset, hazard: "river_flood", maps: [null, null], reportId: ID, info: REPORT, footerUrl: "https://example" }));

const places = async (r) => {
  const book = unz(await toXlsx(r, "https://example"));
  const zipped = unz((await buildZip({ result: { ...r, assets: r.assets.slice(0, 1) }, reader: new Reader(env), image: null, reportId: ID, info: REPORT, links: LINKS })).bytes);
  return {
    text: reportText(r),
    csv: toCsv(r, "https://example"),
    row2: book["xl/worksheets/sheet1.xml"].toString("utf8").match(/<row r="2"[^>]*>.*?<t[^>]*>(.*?)<\/t>/)[1],
    workbook: Object.entries(book).filter(([n]) => n.endsWith(".xml")).map(([, x]) => x.toString("utf8")).join("\n"),
    readme: Object.entries(zipped).find(([n]) => n.endsWith("/README.txt"))[1].toString("utf8"),
    portfolio: await portfolio(r),
    hazard: await hazardPdf(r, r.assets[0]),
  };
};

// The card's About block, cut out of src/app.html and run.
const aboutSrc = (read("../../src/app.html").match(/^  function aboutHtml\([^]*?^  \}$/m) || [""])[0];
ok(aboutSrc.length > 200, "c077 5: the card's aboutHtml was found in app.html");
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const about = (r) => new Function("S", "esc", "whyNot", `${aboutSrc}\nreturn aboutHtml();`)({ result: r }, esc, () => "");

const bare = { ...full };
delete bare.build;
delete bare.data;   // c330: a result from before build numbers has no data code either
for (const [what, r, label] of [
  ["the sample result", full, `version ${APP.version}, build ${CHANGES.length}, data ${full.data.code}`],   // 5
  ["build set to 7", { ...full, build: 7 }, `version ${APP.version}, build 7, data ${full.data.code}`],     // 5: each place reads the result
  ["no build", bare, `version ${APP.version}`],                                     // 6
]) {
  const p = await places(r), S = r.summary;
  eq(p.text.split("\n")[0], `Screened ${S.assets} assets for physical climate risk (${S.located} located). Checked ${r.checked_on}, ${label}.`, `c077 ${what}: the text report's first line`);
  const closing = `Air & Flood Consultants, ${r.checked_on}, ${label}. Scores 1 Very low`;
  ok(p.csv.includes(closing), `c077 ${what}: the CSV's closing line`);
  ok(p.readme.includes(closing), `c077 ${what}: the ZIP's README`);
  ok(p.row2.endsWith(` · ${label}`), `c077 ${what}: Excel, Summary row 2: ${p.row2}`);
  const head = `${ukDate(r.checked_on)}  ·  V${label.slice(1)}  ·  Ref ${ID.slice(0, 8)}`;
  for (const [name, pages] of [["portfolio PDF", p.portfolio], ["hazard PDF", p.hazard]]) {
    ok(pages.length > 1, `c077 ${what}: the ${name} has pages`);
    eq(pages.map((page) => page[2].s), pages.map(() => head), `c077 ${what}: the head of every page of the ${name}`);
    ok(clearHeads(pages), `c077 ${what}: no title of the ${name} reaches the right-hand text`);
  }
  const strings = [p.text, p.csv, p.workbook, p.readme, ...[...p.portfolio, ...p.hazard].flat().map((q) => q.s)];
  ok(strings.every((s) => !s.includes("undefined")), `c077 ${what}: "undefined" is nowhere`);
  const sentence = r.build == null ? ` Screened ${r.checked_on}.</p>` : ` Screened ${r.checked_on} with ${label}.</p>`;
  const card = about(r);
  ok(card.includes(sentence) && !card.includes("undefined"), `c077 ${what}: the card's About line`);
}
ok(about({ ...full, build: 0 }).includes(` with version ${APP.version}, build 0, data ${full.data.code}.</p>`), "c077 card: build 0 is printed");
ok(read("../../src/app.generated.js").includes("var made = r.build == null"), "c077: the card was rebuilt");

// 11. a long asset name is cut short of the right-hand text on the head of a hazard PDF. The second name is full of pairs that
// are kerned, which drawText does not apply.
for (const name of ["Regional distribution centre and head office of the northern operating company, ".repeat(2), "AVATAR WATERWAY LOGISTICS PARK, ".repeat(4)]) {
  const long = name.slice(0, 120);
  eq(long.length, 120, "c077 11: the name has 120 characters");
  const pages = await hazardPdf(full, { ...full.assets[0], name: long });
  ok(pages[0][1].s.endsWith("...") && clearHeads(pages), `c077 11: page 1 cuts "${long.slice(0, 20)}" short of the right-hand text`);
}

// ---------------------------------------------------------------- 8. the demo's cache key holds the build
{
  const before = Object.getOwnPropertyDescriptor(globalThis, "caches"), keys = [];
  Object.defineProperty(globalThis, "caches", { configurable: true, writable: true,
    value: { default: { match: async (req) => { keys.push(req.url); return new Response("kept"); } } } });
  try {
    eq(await (await serveDemo(new Request("https://x/demo"), env, "https://x")).text(), "kept", "c077 8: the kept page is served");
    eq(keys, [`https://x/demo?v=${APP.version}&build=${BUILD}`], "c077 8: and it is kept by release and build");
  } finally {
    if (before) Object.defineProperty(globalThis, "caches", before);
    else delete globalThis.caches;
  }
}
