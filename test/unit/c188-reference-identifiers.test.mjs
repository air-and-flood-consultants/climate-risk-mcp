// c188: every line of the reference list in docs/METHODOLOGY.md carries a DOI, an arXiv id or an address.
//
// This tests that an identifier is there, not that it resolves, and no network call is made: the automatic check of a branch
// resolves each DOI the branch adds. The rule and the three patterns are those of the fleet's citation check (climate_lit.py).
// No total of lines is pinned, so adding a reference with an identifier needs no change here.
import { readFileSync } from "node:fs";
import { ok, eq } from "./check.mjs";

const DOI = /\b10\.\d{4,9}\/[^\s"<>\]\[(){}|`']+/i;
const ARXIV = /\barXiv[:\s]*\d{4}\.\d{4,5}(v\d+)?/i;
const ADDRESS = /https?:\/\/\S+/;

// A reference line starts, once trimmed, with "-", "*" or digits and a full stop
const isReference = (s) => /^([-*]|\d+\.)/.test(s);
const hasIdentifier = (s) => DOI.test(s) || ARXIV.test(s) || ADDRESS.test(s);

// The rule on four lines of its own
ok(hasIdentifier("- CIESIN (2018) Population Density, Revision 11. doi:10.7927/H49C6VHW."), "c188: a line with a DOI passes");
ok(hasIdentifier("- Avanzi, B. et al. (2026) Preprint. arXiv:2612.36566."), "c188: a line with an arXiv id passes");
ok(hasIdentifier("- A technical note. https://example/page."), "c188: a line with an address passes");
ok(!hasIdentifier("- CIESIN (2018) Population Density, Revision 11. NASA SEDAC."), "c188: a line with no identifier fails");

// The list: from the level 2 heading "References" to the next level 2 heading or the end of the file
const lines = readFileSync(new URL("../../docs/METHODOLOGY.md", import.meta.url), "utf8").split(/\r?\n/);
const head = lines.findIndex((l) => l.trimEnd() === "## References");
const after = lines.slice(head + 1);
const end = after.findIndex((l) => l.startsWith("## "));
const list = head < 0 ? [] : (end < 0 ? after : after.slice(0, end)).map((l) => l.trim()).filter(isReference);

ok(list.length >= 60, `c188: the reference list of METHODOLOGY was found and has at least 60 lines (${list.length})`);
eq(list.filter((s) => !hasIdentifier(s)).map((s) => s.slice(0, 80)), [], "c188: every reference line of METHODOLOGY carries a DOI, an arXiv id or an address");
