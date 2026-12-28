// The helper for the unit tests that live in files of their own (c096). It is not a test file: test/unit.mjs runs only the
// files here that end in .test.mjs, in name order, and adds their checks to its own total.
//
// Why: every branch used to add its tests to test/unit.mjs, and branches that touched the same lines met in a merge conflict
// though their changes did not disagree. Two new files never conflict with each other.
//
// Rules for a test file:
//  - One file per item or area, named <item-id>-<short-name>.test.mjs, for example c096-example.test.mjs.
//  - Import what it needs from ../../src/ itself, and ok, eq and sample from ./check.mjs. Nothing else is shared.
//  - It runs before the old blocks of test/unit.mjs and in the same process, so it shares their module instances. Put back
//    in a finally anything it changes that others read: globalThis.fetch, NOMINATIM.gapMs, MAX_TILES.tracks, any exported
//    object of src/.
//  - It never edits another item's file. Anything two files share goes into this helper.
//  - A throw at its top level, or in a top-level await, counts as one failure and the line "FAIL test/unit/<file> stopped".
//  - The line "ok   input parsing (N checks)" in test/unit.mjs prints the running total, which already holds the checks of
//    these files, so with a file here it reads higher than the number of input checks. The final total is right.
import { readFileSync } from "node:fs";
import { screenPortfolio, buildResult } from "../../src/screen.js";
import { fakeEnv } from "../env.mjs";

export const tally = { passed: 0, failures: 0 };
export const ok = (cond, msg) => { if (cond) { tally.passed++; } else { tally.failures++; console.log("FAIL", msg); } };
export const eq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), `${msg}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);

// The page counts the PDFs of the 12 sample assets may have, kept in one place (c166): a change of page count is made here.
export const HAZARD_PDF_PAGES = [4, 5];          // one hazard's PDF (report.js buildHazardPdf)
// 7 or 8 (c036): the method pages grow with their wording (c036, c033, c103), and an exact count sent each back a round
export const PORTFOLIO_PAGES = [7, 8];           // the portfolio PDF (report.js buildPdf)
// 8 or 9 for one case only (c199; Climate/director/decisions/c199-wildfire-damage-is-not-from-a-published-20261227-1647.md):
// all 12 sample assets flagged by c220's note, where the limits run three lines on to a ninth page
export const PORTFOLIO_PAGES_ALL_CAUGHT = [8, 9];

// The 12 sample assets, screened once and kept: { env, rows, run, res, A }, the same as the variables of test/unit.mjs under
// "screening the sample portfolio" (A is keyed by ref). Nothing is screened until a file calls it.
let screened = null;
export function sample() {
  screened ??= (async () => {
    const env = fakeEnv();
    const lines = readFileSync(new URL("../../samples/sample-portfolio.csv", import.meta.url), "utf8").trim().split(/\r?\n/);
    const H0 = lines[0].split(",");
    const rows = lines.slice(1).map((l) => Object.fromEntries(l.split(",").map((v, i) => [H0[i], v])));
    const run = await screenPortfolio(rows, env, {});
    const res = buildResult(run, "2026-12-03");
    const A = Object.fromEntries(res.full.assets.map((a) => [a.ref, a]));
    return { env, rows, run, res, A };
  })();
  return screened;
}
