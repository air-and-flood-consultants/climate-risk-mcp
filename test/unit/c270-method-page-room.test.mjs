// c270: the portfolio PDF's method pages are set closer (2.2 points added to the type size in place of 3), so that more limits fit
// before a ninth page. Every word is still there, in its order; no line is closer than 10.2 points to the next; the page count is
// in the usual limits; no heading ends a page. Spec: Climate/specs/c270 (Test plan). It prints the room left on every run.
import { PDFDocument, PDFArray, decodePDFRawStream } from "pdf-lib";
import { buildResult, METHOD } from "../../src/screen.js";
import { buildPdf, portfolioFlags, PORTFOLIO_FLAG_COUNTS } from "../../src/report.js";
import { SCORE_NOTE } from "../../src/exports.js";
import { jumpLine } from "../../src/river.js";
import { SWAP } from "../../src/ascii.js";
import { REPORT, LINKS } from "../../src/config.js";
import { ok, eq, sample, PORTFOLIO_PAGES } from "./check.mjs";

const { run: SAMPLE, res, A } = await sample();
const GAP = 2.2, LEAST = 10.2, LIMIT_PITCH = 8.2 + GAP, BOTTOM = 66;       // BOTTOM: para starts a line while the height is 66 or more
const near = (a, b) => Math.abs(a - b) < 0.01;
const flat = (t) => [...t].map((ch) => SWAP[ch] ?? ch).join("").split(/\s+/).filter(Boolean).join(" ");

// Each page as the strings it draws, with each one's type size and baseline.
const pagesOf = async (bytes) => {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((p) => {
    const c = p.node.Contents();
    const streams = c instanceof PDFArray ? c.asArray().map((r) => doc.context.lookup(r)) : [c];
    const body = streams.map((s) => Buffer.from(decodePDFRawStream(s).decode()).toString("latin1")).join("\n");
    return [...body.matchAll(/([\d.]+) Tf\s[^]*?1 0 0 1 (-?[\d.]+) (-?[\d.]+) Tm\s*<([0-9A-Fa-f]+)>\s*Tj/g)]
      .map((m) => ({ size: Number(m[1]), y: Number(m[3]), t: Buffer.from(m[4], "hex").toString("latin1") }));
  });
};

// The method section as the PDF should print it: each paragraph in order, a heading marked.
const paragraphs = (full) => {
  const H = ["today", "ssp126_2050", "ssp245_2050", "ssp585_2050", "ssp585_2100", "rcp45_2050", "rcp85_2050"].map((k) => full.horizons.find((h) => h.id === k));
  const flags = portfolioFlags(full, H), jump = jumpLine(full.assets), M = full.method;
  const p = (text) => ({ text }), head = (text) => ({ text, heading: true });
  return [
    p(M.scale), p(SCORE_NOTE), p(M.scenarios.replace("the card flags these", "page 1 stars them; see Flags")),
    head("Flags"),
    ...flags.list.map((f) => p(`* ${f.note} (${f.assets} of ${flags.located} assets): ${f.views.map((h) => h.short).join("; ")}`)),
    p(PORTFOLIO_FLAG_COUNTS), ...(jump ? [p(jump)] : []),
    p(M.impacts), p(M.var),
    ...full.hazards.flatMap((z) => [head(`${z.label} (${z.type})`), p(`${z.measure}. Bands 1 to 5: ${z.bands.join("; ")}.${z.impact ? ` Impact: ${z.impact}.` : ""} Source: ${z.source}.`)]),
    head("Data and licences"), p(full.attribution),
    head("Limitations"), ...METHOD.limits.map((t) => p(`- ${t}`)),
  ];
};

// The 12 sample assets, all flagged by c220's note (its longest case here). The sample run is shared, so nothing in it is changed.
const caught = { ...SAMPLE, assets: SAMPLE.assets.map((a) => (A[a.ref] ? { ...a, ctx: { ...a.ctx, riverReason: "depth_jump" } } : a)) };
const room = [];
for (const [label, full] of [["sample", res.full], ["all 12 flagged", buildResult(caught, "2026-12-27").full]]) {
  const stats = {};
  const pages = await pagesOf(await buildPdf({ result: full, image: null, reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: LINKS.pdfFooter, stats }));
  eq(!!jumpLine(full.assets), label === "all 12 flagged", `c270 ${label}: c220's line is in the flagged case only`);

  // the method pages' lines, in the order drawn, without each page's header and footer
  const titles = pages.map((p) => p[1].t), first = titles.indexOf("Method, sources and limits");
  const lines = pages.slice(first).flatMap((p, page) => p.filter((l) => l.y > 30 && l.y < 511).map((l) => ({ ...l, page })));

  // 1. words: each paragraph whole, in this order, and nothing else
  const want = paragraphs(full), missing = [], headings = [];
  let i = 0;
  for (const [n, para] of want.entries()) {
    const text = flat(para.text), from = i;
    let got = "";
    while (i < lines.length && got.length < text.length) { got = got ? `${got} ${lines[i].t}` : lines[i].t; lines[i].para = n; i++; }
    if (got !== text) { missing.push(`paragraph ${n} from line ${from}: ${got.slice(0, 80)} | wanted ${text.slice(0, 80)}`); break; }
    if (para.heading) headings.push(from);
  }
  eq([missing, i], [[], lines.length], `c270 ${label}: the method pages hold every paragraph whole and in order, and nothing else`);

  // 2. pitch: within a paragraph exactly the type size plus 2.2; between paragraphs the same plus the block space of 0, 4 or 8
  const close = [], loose = [];
  lines.slice(1).forEach((l, k) => {
    const was = lines[k];
    if (l.page !== was.page) return;
    const d = was.y - l.y, extra = d - l.size - GAP;
    if (d < LEAST - 0.01) close.push([l.t.slice(0, 40), d]);
    if (!(l.para === was.para ? near(extra, 0) : [0, 4, 8].some((s) => near(extra, s)))) loose.push([l.t.slice(0, 40), d, l.size]);
  });
  eq(close.slice(0, 3), [], `c270 ${label}: no two lines are closer than ${LEAST} points`);
  eq(loose.slice(0, 3), [], `c270 ${label}: lines are the type size plus ${GAP} apart, with 0, 4 or 8 more between blocks`);

  // 3. pages, and the room left
  const free = stats.end < BOTTOM ? 0 : Math.floor((stats.end - BOTTOM) / LIMIT_PITCH + 1e-9) + 1;
  ok(PORTFOLIO_PAGES.includes(pages.length), `c270 ${label}: the portfolio PDF has ${PORTFOLIO_PAGES.join(" or ")} pages (${pages.length}, with ${free} more one-line limits fitting on the last)`);
  eq([stats.pages, stats.titles], [pages.length, titles], `c270 ${label}: stats holds the page count and titles`);
  ok(near(stats.end, lines.at(-1).y - GAP), `c270 ${label}: stats.end is where the last line ends (${stats.end}, last baseline ${lines.at(-1).y})`);
  room.push(`${label} ${pages.length} pages, ${free} more one-line limits fit on page ${pages.length}`);

  // 4. headings: each has a line under it on its page
  eq(headings.filter((k) => lines[k + 1]?.page !== lines[k].page).map((k) => lines[k].t), [], `c270 ${label}: no heading is the last line on its page`);
  eq(headings.length, want.filter((p) => p.heading).length, `c270 ${label}: every heading was looked at`);
}

process.setMaxListeners(process.getMaxListeners() + 1);
process.on("exit", () => console.log(`c270 portfolio PDF room: ${room.join("; ")}`));
