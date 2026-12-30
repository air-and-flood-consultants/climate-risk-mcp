// c132: what the ZIP's README says the status column of maps/index.csv means. Spec: Climate/specs/c132 (Test plan). Its own file (c096), with
// its own imports. Text only: no score, impact or value at risk is made or changed, so nothing here is a pin of a number the engine returns.
import { inflateRawSync } from "node:zlib";
import * as check from "./check.mjs";
import { buildResult, screenPortfolio } from "../../src/screen.js";
import { buildZip, ZIP_BUDGET } from "../../src/zipexport.js";
import { Reader } from "../../src/grids.js";
import { REPORT, LINKS } from "../../src/config.js";

// The fleet's test runner shows only the end of a test's output, so the failures of this file are printed again at exit, after everything else.
const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); check.ok(c, m); };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) fails.push(`${m}: got ${JSON.stringify(a).slice(0, 300)}, want ${JSON.stringify(b).slice(0, 300)}`); check.eq(a, b, m); };
process.on("exit", () => { if (fails.length) console.log("c132 FAILURES (" + fails.length + "):\n" + fails.join("\n")); });

// The text of one entry of a ZIP, found by the end of its name. The end record has no comment.
function entryText(z, suffix) {
  const dv = new DataView(z.buffer, z.byteOffset, z.byteLength), end = z.length - 22;
  let p = dv.getUint32(end + 16, true);
  for (let i = 0, n = dv.getUint16(end + 10, true); i < n; i++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    if (Buffer.from(z.subarray(p + 46, p + 46 + nl)).toString("utf8").endsWith(suffix)) {
      const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true), raw = z.subarray(start, start + csize);
      return Buffer.from(method === 8 ? inflateRawSync(raw) : raw).toString("utf8");
    }
    p += 46 + nl + el + cl;
  }
  return null;
}

function parseCsv(text) {                                   // BOM and CRLF as toCsv writes them; "" inside quotes
  const rows = [];
  let row = [], cell = "", q = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\r") { /* the \n that follows ends the row */ }
    else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const REPORT_ID = "TESTTESTTESTTEST";
// The line the README gives the index, as the spec writes it (with the reviewer's "if it is in this ZIP"; c283 adds what the
// own square holds on a coast).
const LINE = "maps/index.csv   One row per map: asset, hazard, view, file, status, the grid, the asset's own square (on coastal flood and sea level maps, the depth the score read, which can differ from that square's value), its score and flags. "
  + "Status is drawn (the picture is in maps/), not drawn (no picture of this map in this ZIP; when the map was drawn but its picture could not be made, "
  + "the asset's hazard PDF, if it is in this ZIP, still shows it) or left out (to keep the ZIP under 24 MiB).";
// Each status the index can hold, with the words the line uses to introduce it.
const INTRO = { "drawn": "Status is drawn (", "not drawn": ", not drawn (", "left out": " or left out (" };

// P02, Rotterdam port warehouse, alone: 9 hazards x 2 views = 18 rows. The same env as c005's tests (check.sample()'s fakeEnv()).
const sampled = await check.sample();
const p02 = buildResult(await screenPortfolio(sampled.rows.filter((r) => r.ref === "P02"), sampled.env, {}), "2026-12-14").full;
const build = (result, over) => buildZip({ result, reader: new Reader(sampled.env), image: null, reportId: REPORT_ID, info: REPORT, links: LINKS, ...over });
const down = () => new Reader({ ASSETS: { fetch: async () => { throw new Error("tiles down"); } } }, "https://x");
const readmeOf = (z) => entryText(z.bytes, "/README.txt");
const statusesOf = (z) => { const r = parseCsv(entryText(z.bytes, "/maps/index.csv")), at = r[0].indexOf("status"); return { rows: r.length - 1, found: [...new Set(r.slice(1).map((v) => v[at]))] }; };

// ---- test 1: the README line
const zOk = await build(p02);
{
  const readme = readmeOf(zOk), lines = readme.split("\r\n");
  eq(ZIP_BUDGET / 1048576, 24, "README line: the 24 in the line is ZIP_BUDGET in MiB (24 x 1024 x 1024 / 1048576)");
  ok(lines.includes(LINE), "README line: README.txt holds the line for maps/index.csv exactly, with 24 MiB, as one line");
  ok(readme.includes("the asset's hazard PDF, if it is in this ZIP, still shows it"), "README line: it says the hazard PDF shows the map only if that PDF is in this ZIP");
  ok(!readme.includes("whether it was drawn"), "README line: the old words 'whether it was drawn' are gone");
  ok(!readme.includes("\r\nLeft out to keep the ZIP under 24 MiB\r\n"), "README line: nothing is left out in the one-asset ZIP, so there is no 'Left out' heading");
}

// ---- test 2: the words match the column
{
  // drawn: every tile is readable. not drawn: no tile can be read, so no map is drawn. left out: a budget the report files and the charts
  // already use up, so the first map does not fit and every map is left out.
  const zDown = await build(p02, { reader: down() }), zNone = await build(p02, { budget: 0 });
  const got = { drawn: statusesOf(zOk), "not drawn": statusesOf(zDown), "left out": statusesOf(zNone) };
  for (const [word, g] of Object.entries(got)) eq([g.rows, g.found], [18, [word]], `status: the one-asset ZIP made to give '${word}' has 18 index rows, all '${word}'`);
  const seen = [...new Set(Object.values(got).flatMap((g) => g.found))].sort();
  eq(seen, Object.keys(INTRO).sort(), "status: across the three ZIPs the index holds exactly the three statuses the README names");
  for (const [name, z] of [["drawn", zOk], ["not drawn", zDown], ["left out", zNone]]) {
    const line = readmeOf(z).split("\r\n").find((l) => l.startsWith("maps/index.csv"));
    ok(line === LINE, `status: the README of the '${name}' ZIP has the same line for maps/index.csv`);
    for (const [status, intro] of Object.entries(INTRO)) ok(line?.includes(intro), `status: the line introduces '${status}' as "${intro}"`);
  }
  ok(readmeOf(zNone).includes("\r\nLeft out to keep the ZIP under 24 MiB\r\n"), "status: the README of the 'left out' ZIP has the heading 'Left out to keep the ZIP under 24 MiB' that the line points to");
}
