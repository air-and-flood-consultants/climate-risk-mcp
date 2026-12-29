// c271: beside the local sea level rise, the engine and METHODOLOGY say that the metres do not show how much more often an
// extreme sea level will be reached. Words only. Spec: Climate/specs/c271 (Test plan 1 to 7), with the additions of spec
// review r1 (Hall's value at Charleston, and the published numbers of the example). The texts are written out here, not read back.
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { ok, eq, sample } from "./check.mjs";
import { METHOD, LIMIT_HAZARDS } from "../../src/screen.js";
import { buildHazardPdf } from "../../src/report.js";
import { HAZARD_IDS } from "../../src/hazards.js";
import { REPORT } from "../../src/config.js";

const A = "The metres do not show how much more often an extreme sea level will be reached; how much high waters vary there matters too.";
const START = "The local sea level rise figure is the median";
const BEFORE = "The local sea level rise figure is the median of the IPCC AR6 projections. It includes long-term land motion as one constant rate at each place, estimated from tide gauges, so fast local sinking, for example where groundwater is pumped, can be missing and the rise there can be greater than shown. The sea level rise score does not use this figure: it comes from the coastal flood maps, whose subsidence is modelled separately. The figure is a smoothed value from a 1 degree grid, so it need not equal the IPCC's value at the nearest tide gauge. The coastal flood maps were made with an earlier sea level projection, as their method paper describes, so the mapped depth does not follow from this figure.";

// ---------------------------------------------------------------- 1 to 3. the sentence
const holds = METHOD.limits.map((t, i) => [t, i]).filter(([t]) => t.includes(A));
eq(holds.length, 1, "c271 1: exactly one limit holds the sentence");
const [limit, place] = holds[0] ?? ["", -1];
ok(limit.startsWith(START) && limit.endsWith(A), "c271 1: it is the limit on the local rise, and the sentence ends it");
eq(LIMIT_HAZARDS[place], ["sea_level_rise"], "c271 1: the limit's tag");
eq(limit, `${BEFORE} ${A}`, "c271 2: the rest of the limit is as it was, word for word");
ok(A.split(/\s+/).length <= 30 && !/\d/.test(A) && !/flood/i.test(A), "c271 3: 30 words or fewer, no digit, no \"flood\"");

// ---------------------------------------------------------------- 4. of the nine hazard PDFs, one prints it
const { res } = await sample();
const full = res.full;
const flat = (s) => s.replace(/\s+/g, "");
const pdfText = (bytes) => {
  const buf = Buffer.from(bytes), latin = buf.toString("latin1");
  let t = "";
  for (const m of latin.matchAll(/stream\r?\n/g)) {
    const end = latin.indexOf("endstream", m.index + m[0].length);
    let raw; try { raw = inflateSync(buf.subarray(m.index + m[0].length, end)); } catch { continue; }
    for (const s of raw.toString("latin1").matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)) t += Buffer.from(s[1], "hex").toString("latin1");
  }
  return flat(t);
};
const printed = [];
for (const hazard of HAZARD_IDS) {
  const t = pdfText(await buildHazardPdf({ result: full, asset: full.assets[1], hazard, maps: [null, null], reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: "https://example" }));
  if (t.includes(flat(A))) printed.push(hazard);
}
eq([HAZARD_IDS.length, printed], [9, ["sea_level_rise"]], "c271 4: only the sea level rise PDF prints the sentence");

// ---------------------------------------------------------------- 5 to 7. the documents
const read = (name) => readFileSync(new URL(`../../${name}`, import.meta.url), "utf8");
const doc = read("docs/METHODOLOGY.md");
const oneLine = (s) => s.replace(/\s+/g, " ");
const between = (s, from, to) => { const i = s.indexOf(from), j = s.indexOf(to, i + from.length); return i < 0 || j < 0 ? "" : s.slice(i, j); };
const HEAD = "**The metres do not show how much more often an extreme sea level will be reached (added December 2026).**";

ok(oneLine(doc).includes(`- ${BEFORE} ${A}`), "c271 5: METHODOLOGY's list of limits holds the sentence");
const seven = oneLine(between(doc, "\n## 7. ", "\n## 8. "));
for (const words of ["A low factor is not a low risk", "The factor is not a risk rating", "about 5, or about 7", "about 3,400", "read its factor with care",
  "at least some height", "calling every gauge yearly", "picked by hand", "the test could show little", "1.18 m at one gauge, Charleston",
  "1.07 m", "0.55 m", "about 1,400", "about 340"])
  ok(seven.includes(words), `c271 5: section 7 says "${words}"`);
const passage = between(doc, HEAD, "\n- **Drying and drought");
ok(passage.length > 0 && !oneLine(passage).includes("either way"), "c271 5: the passage sits in the sea level rise bullet and does not say \"either way\"");

const refs = doc.slice(doc.indexOf("\n## References")).split("\n").filter((l) => l.startsWith("- "));
const refLine = (doi) => refs.find((l) => l.includes(`doi:${doi}`)) || "";
const DOIS = ["10.1038/s41467-019-14049-6", "10.1088/2515-7620/ad431e", "10.5285/6b33327d0d0d4bcca872b431279086db", "10.1007/s10584-021-03288-6"];
eq(DOIS.filter((d) => !refLine(d)), [], "c271 6: the references hold the four DOIs");
ok(refLine(DOIS[2]).startsWith("- Hermans, T.") && refLine(DOIS[2]).includes("facts_esl_af_allow_ssp245_2100.txt"), "c271 6: the Hermans line names the text table that was read");

const entry = between(read("CHANGELOG.md"), "### Documented: metres of sea level rise do not show how often an extreme level is reached (c271)", "\n### ");
ok(entry.length > 0, "c271: the CHANGELOG has the entry");
eq([A, passage, entry, ...DOIS.map(refLine)].filter((t) => t.includes("—")), [], "c271 7: no new text has an em dash");
