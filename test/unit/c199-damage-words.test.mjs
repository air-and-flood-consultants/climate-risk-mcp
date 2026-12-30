// c199: the words on what the damage figures rest on. Wildfire damage is one assumed loss rate, not a published curve; the
// heat curve is used for moderate work and shifted by AFC; a new limit on wildfire; and where the flood damage without
// defences is printed, held to the outputs themselves. Spec: Climate/specs/c199 (Test plan). Words only: no figure changes.
import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import { PDFDocument, PDFArray, decodePDFRawStream } from "pdf-lib";
import * as check from "./check.mjs";
import { METHOD, LIMIT_HAZARDS, screenPortfolio, buildResult } from "../../src/screen.js";
import { HAZARDS, HAZARD_IDS } from "../../src/hazards.js";
import { BASIS_NOTE, toCsv, xlsxSheets } from "../../src/exports.js";
import { reportText } from "../../src/text.js";
import { PAGES } from "../../src/pages.js";
import { buildHazardPdf, buildPdf, hazardPdfModel } from "../../src/report.js";
import { buildZip } from "../../src/zipexport.js";
import { Reader } from "../../src/grids.js";
import { REPORT, LINKS } from "../../src/config.js";

// The test runner shows only the end of the output, so this file's failures are printed again at exit.
const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); check.ok(c, m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)?.slice(0, 400)}, want ${JSON.stringify(b)?.slice(0, 400)}`);
process.setMaxListeners(process.getMaxListeners() + 1); // room for this file's exit listener, so Node prints no warning
process.on("exit", () => { if (fails.length) console.log(`c199 FAILURES (${fails.length}):\n${fails.slice(0, 8).join("\n")}`); });

const EM_DASH = String.fromCharCode(0x2014);
const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const flat = (s) => s.replace(/\s+/g, " ");
const times = (hay, needle) => hay.split(needle).length - 1;

const { env, rows, res } = await check.sample();
const full = res.full;
const md = reportText(full);
const cardSrc = read("src/app.html");
const readme = flat(read("README.md"));
const method = read("docs/METHODOLOGY.md");

// ---------------------------------------------------------------- A. the returned texts: "published curves" never stands alone
const generic = METHOD.limits.filter((t) => t.includes("generic published curves"));
eq(generic.length, 1, "c199 A: one limit names the generic published curves");
const hint = cardSrc.split("\n").find((l) => l.includes('S.view === "impacts") out.push')) || "";
const sentences = (s) => flat(s).split(/(?<=\.)\s+/).filter((x) => x.includes("published curves"));
const saysRate = (s) => s.includes("assumed loss rate") || s.includes("loss rate that AFC assumes");
for (const [name, text] of [["BASIS_NOTE", BASIS_NOTE], ["the generic curves limit", generic[0] || ""], ["the landing page", Object.values(PAGES).join(" ")], ["the card's hint", hint]]) {
  const found = sentences(text);
  ok(found.length > 0 && found.every(saysRate), `c199 A: every sentence of ${name} with "published curves" names wildfire's assumed loss rate (${found.length})`);
}
eq([times(md, "generic damage curves"), times(md, "generic damage curves (wildfire: an assumed loss rate)")], [1, 1], "c199 A: the text report's curves carry the bracket");
ok(read("src/app.generated.js").includes("from generic published curves for each asset type (wildfire damage: one loss rate that AFC assumes)."), "c199 A: app.generated.js holds the card's new hint");

// A. the documents
const RATE = "wildfire damage is one loss rate that AFC assumes";
const bulletOf = (text, start) => flat((text.split(start)[1] || "").split(/\n(?:- |\n## )/)[0]);
ok(bulletOf(read("README.md"), "- **Impacts.**").includes(RATE), "c199 A: the README's impacts bullet");
ok(bulletOf(read("README.md"), "- Damage and disruption use generic curves").includes(RATE), "c199 A: the README's limit on generic curves");
const curves = bulletOf(method, "- **Generic curves.**");
ok(curves.includes("Wildfire damage has no curve"), "c199 A: METHODOLOGY's generic curves bullet");

// ---------------------------------------------------------------- B. the heat curve is one curve, and the shifts are AFC's
const heat = HAZARDS.find((z) => z.id === "extreme_heat").impact;
for (const [name, text] of [["METHOD.impacts", METHOD.impacts], ["the extreme heat impact text", heat]]) {
  ok(text.includes("which AFC uses for moderate work") && text.includes("shifts for light") && !text.includes("by work intensity"), `c199 B: ${name}`);
}

// ---------------------------------------------------------------- C1. the new limit
const east = METHOD.limits.filter((t) => t.includes("eastern United States"));
eq(east.length, 1, "c199 C1: one limit mentions the eastern United States");
const limit = east[0] || "";
const at = METHOD.limits.indexOf(limit);
const heatAt = METHOD.limits.findIndex((t) => t.startsWith("Today's count of days above 35 C"));
eq([LIMIT_HAZARDS[at], LIMIT_HAZARDS[heatAt], at, LIMIT_HAZARDS.length], [["wildfire"], ["extreme_heat"], heatAt - 1, METHOD.limits.length], "c199 C1: tagged wildfire, straight before the extreme heat limit");
const asset = full.assets.find((a) => a.overall);
eq(HAZARD_IDS.filter((h) => hazardPdfModel(full, asset, h).limits.includes(limit)), ["wildfire"], "c199 C1: only the wildfire PDF prints it");
eq(["Midwest", "Kansas, Oklahoma and Texas", "Planned burning", "likely reason in the east"].filter((s) => !limit.includes(s)), [], "c199 C1: what it says");
ok(!/\d/.test(limit.replace("section 7", "")), "c199 C1: no figure, only the section number");

// ---------------------------------------------------------------- C2. the text report
const SENTENCE = "Summed over the eastern United States (the Midwest included) and the Southern Great Plains (Kansas, Oklahoma and Texas), this method's wildfire damage is far above recorded building losses (methodology, section 7).";
eq(times(md, SENTENCE), 1, "c199 C2: the text report has the sentence once");

// ---------------------------------------------------------------- C3. METHODOLOGY section 7
const START = "- **Wildfire damage summed over the United States (December 2026).**";
eq(times(method, START), 1, "c199 C3: the bullet, once");
const sum = bulletOf(method, START);
eq(["12,876", "417", "6,058", "3,795", "6,307", "493", "200", "126", "section 4", "unless it escapes"].filter((s) => !sum.includes(s)), [], "c199 C3: each pair of figures, read in the bullet alone");
const references = method.slice(method.indexOf("\n## References"));
eq(["10.1126/science.adr5127", "10.1038/s43247-026-03336-y"].filter((s) => !references.includes(s)), [], "c199 C3: both references");

// ---------------------------------------------------------------- D. the sentence held to the outputs
// Each output of the spec's table is made twice, as it is and with the figure without defences changed, so that an output
// which prints the figure differs however it rounds it. The full result is left out of the set: it is the data behind the
// outputs, not one of them.
const bodies = async (bytes) => {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((p) => {
    const c = p.node.Contents();
    const streams = c instanceof PDFArray ? c.asArray().map((r) => doc.context.lookup(r)) : [c];
    const body = streams.map((s) => Buffer.from(decodePDFRawStream(s).decode()).toString("latin1")).join("\n");
    return [...body.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)].map((m) => Buffer.from(m[1], "hex").toString("latin1")).join(" ");
  }).join(" ");
};
const pdfArgs = { reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: LINKS.pdfFooter };
const hazardPdf = async (result, a, hazard) => bodies(await buildHazardPdf({ ...pdfArgs, result, asset: a, hazard, maps: [null, null] }));
// The card's asset panel, cut out of src/app.html and run, as c229-operations-lost-cell.test.mjs does.
const fnSrc = (name) => (cardSrc.match(new RegExp(`^  function ${name}\\(.*\\}$`, "m")) || cardSrc.match(new RegExp(`^  function ${name}\\([^]*?^  \\}$`, "m")) || [""])[0];
const CARD_FNS = ["esc", "whyNot", "chip", "chipLabel", "horizon", "scenLabel", "fmtN", "fmtP", "fmtD", "detailHtml", "hazardPdfLine"];
eq(CARD_FNS.filter((n) => !fnSrc(n)), [], "c199 D: the card's functions were found in app.html");
const panel = (r, a) => {
  const S = { result: r, horizon: "today", fam: "ssp", scen: { ssp: "245", rcp: "45" }, sel: a.i, hp: { busy: null, status: "", error: false, url: {}, last: null, key: null } };
  const CFG = { bands: r.bands, hazards: r.hazards, horizons: r.horizons, years: r.years, scenarios: r.scenarios, families: r.families };
  return new Function("S", "CFG", "BANDS", "HZ", `${CARD_FNS.map(fnSrc).join("\n")}\nreturn detailHtml();`)(S, CFG, [null, ...r.bands], r.hazards);
};
// The card's table has no code that reads the figure: the one line of the card that does is in the asset panel.
const reading = cardSrc.split("\n").filter((l) => l.includes("ead_unprotected"));
ok(reading.length === 1 && fnSrc("detailHtml").includes(reading[0]), "c199 D: the card reads the figure in the asset panel only, not in the table");
// The ZIP's maps/index.csv, of a ZIP of one asset. The ZIP's PDFs and workbook are the ones compared on their own here.
const indexCsv = async (result) => {
  const z = Buffer.from((await buildZip({ result, reader: new Reader(env), image: null, reportId: "TESTTESTTESTTEST", info: REPORT, links: LINKS })).bytes);
  const end = z.length - 22;
  for (let i = 0, p = z.readUInt32LE(end + 16); i < z.readUInt16LE(end + 10); i++) {
    const nl = z.readUInt16LE(p + 28), off = z.readUInt32LE(p + 42), size = z.readUInt32LE(p + 20);
    if (z.subarray(p + 46, p + 46 + nl).toString("utf8").endsWith("maps/index.csv")) {
      const start = off + 30 + z.readUInt16LE(off + 26) + z.readUInt16LE(off + 28), raw = z.subarray(start, start + size);
      return (z.readUInt16LE(p + 10) === 8 ? inflateRawSync(raw) : raw).toString("utf8");
    }
    p += 46 + nl + z.readUInt16LE(p + 30) + z.readUInt16LE(p + 32);
  }
  return "";
};
const outputs = async (result, a) => {
  const sheets = xlsxSheets(result, LINKS.exportFooter);
  const hazardPdfs = {};
  for (const h of HAZARD_IDS) hazardPdfs[h === "river_flood" || h === "coastal_flood" ? `${h.split("_")[0]} flood PDF` : `${h} PDF`] = await hazardPdf(result, a, h);
  return {
    "card asset detail": panel(result, a),
    ...Object.fromEntries(sheets.map((s) => [`Excel ${s.name}`, s.xml])),
    CSV: toCsv(result, LINKS.exportFooter),
    "text report": reportText(result),
    ...hazardPdfs,
    "portfolio PDF": await bodies(await buildPdf({ ...pdfArgs, result, image: null })),
    "ZIP maps/index.csv": await indexCsv({ ...result, assets: [a] }),
  };
};

for (const [hazard, pdfName, ref] of [["coastal_flood", "coastal flood PDF", "P12"], ["river_flood", "river flood PDF", null]]) {
  const has = (a) => a.scores?.[hazard]?.today?.impact?.ead_unprotected != null;
  const a = full.assets.find((x) => (ref ? x.ref === ref : has(x)));
  ok(!!a && has(a), `c199 D: a sample asset whose ${hazard} damage differs with and without defences`);
  if (!a || !has(a)) continue;
  const changed = structuredClone(full);
  const b = changed.assets.find((x) => x.ref === a.ref);
  b.scores[hazard].today.impact.ead_unprotected = 0.7777777;
  const was = await outputs(full, a), is = await outputs(changed, b);
  ok(Object.values(was).every((s) => s.length > 0), `c199 D ${hazard}: every output was made`);
  eq(Object.keys(was).filter((k) => was[k] !== is[k]).sort(), ["Excel Impacts", "card asset detail", pdfName].sort(), `c199 D ${hazard}: the outputs that print the figure without defences`);
  // and as each of the three writes it
  const v = a.scores[hazard].today.impact.ead_unprotected * 100;
  ok(was["card asset detail"].includes("without the defences") && was[pdfName].includes(v.toFixed(3)) && was["Excel Impacts"].includes(`>${Number(v.toFixed(4))}<`),
    `c199 D ${hazard}: the figure ${v.toFixed(3)} is in the card, the PDF and the Excel Impacts sheet`);
}
// The short summary is made from the run, so it is compared on a run of its own.
{
  const run = await screenPortfolio(rows.filter((r) => r.ref === "P12"), env, {});
  const before = buildResult(run, "2026-12-03").text;
  run.assets[0].scores.coastal_flood.today.impact.ead_unprotected = 0.7777777;
  const after = buildResult(run, "2026-12-03");
  eq([after.full.assets[0].scores.coastal_flood.today.impact.ead_unprotected != null, after.text === before], [true, true], "c199 D: the short summary does not print the figure");
}
// The two texts name those three outputs.
const coastal = HAZARDS.find((z) => z.id === "coastal_flood").impact;
ok(METHOD.impacts.includes("with the figure without defences in the card, Excel and the flood PDFs;"), "c199 D: METHOD.impacts names them");
ok(coastal.includes("the figure without defences is in the card's asset detail, the Excel Impacts sheet and the coastal flood PDF;"), "c199 D: the coastal impact text names them");

// ---------------------------------------------------------------- E. the pointer, and no em dash
ok(flat(method).includes("A fire at the asset costs 11% of value whatever the building (see \"Wildfire loss given fire\", above)."), "c199 E: the pointer after \"whatever the building\"");
eq([BASIS_NOTE, generic[0] || "", limit, SENTENCE, METHOD.impacts, heat, coastal, hint, sum, curves, readme].filter((s) => s.includes(EM_DASH)).map((s) => s.slice(0, 60)), [], "c199: no em dash in any new text");
