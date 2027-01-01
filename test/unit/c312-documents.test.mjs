// c312: small corrections to METHODOLOGY and the CHANGELOG, and why the 1-in-100 event damage is not added up across assets.
// Words only: no score, figure or text that the tool returns changes. Spec: Climate/specs/c312. One block for each part, so
// that a struck part takes its block. The blank lines before CHANGELOG headings (part G) were checked by hand and have no
// test: the union merge of the CHANGELOG can drop them on any branch (spec review of c312).
import { readFileSync } from "node:fs";
import { ok, eq, sample } from "./check.mjs";

const EM_DASH = String.fromCharCode(0x2014);
const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const flat = (s) => s.replace(/\s+/g, " ");
const times = (hay, needle) => hay.split(needle).length - 1;

const md = read("docs/METHODOLOGY.md"), all = flat(md), log = read("CHANGELOG.md");
// A CHANGELOG entry, from the end of its heading to the next heading.
const entry = (heading) => flat((log.split(heading)[1] || "").split("\n### ")[0]);
const c276 = entry("the licence table, the README and the changelog (c276)");
const c301 = entry("which of two published fits it uses (c301)");
const c305 = entry("a district whose name only contains the word (c305)");
const c306 = entry("as an assumed office (c306)");
const added = [];
const once = (hay, needle, msg) => { eq(times(hay, needle), 1, msg); added.push(needle); };

// ---------------------------------------------------------------- A: heat loss under the other family of curves
once(all, "In dry heat, where most hot days are above 40 C, or above 35 C for heavy work, the HOTHAPS loss can be the higher.", "c312 A1: dry heat");
once(all, "at least half of the heat loss figures in the result", "c312 A2: METHODOLOGY");
once(c276, "at least half of the heat loss figures at the 12 sample assets", "c312 A2: c276's entry");
eq([times(all, "at least half of the heat losses"), times(flat(log), "at least half of the heat losses")], [0, 0], "c312 A2: the old words are gone");

// ---------------------------------------------------------------- B: a name given alone
once(all, "can hold only a building, a street or another place smaller than a region that is not a town or district of that name", "c312 B1: what the country given can hold");
once(c305, "since something else, such as a building, a street or a district with another name, was found there", "c312 B2: c305's entry");
once(all, "(the word \"District\" at the end of the service's name does not count)", "c312 B3: whose name");
eq(times(all, "at its end does not count"), 0, "c312 B3: the old words are gone");

// ---------------------------------------------------------------- C: why the 1-in-100 figures are not added across assets
const bullet = flat((md.split("- **1-in-100 event damage (11 December 2026).**")[1] || "").split("\n- **")[0]).trim();
const why = bullet.slice(bullet.indexOf("Why it is not summed:"));
ok(bullet.includes("The files and text report carry it; the card does not. Why it is not summed:"), "c312 C: at the end of the bullet");
const { res } = await sample();
const assets = res.full.assets;
const millions = (f) => assets.reduce((t, a) => t + f(a, a.risk.per.today), 0) / 1e6;
// The two sums are the engine's own, so a later change to a sample asset can't leave the passage stale unseen. The two
// independent figures (about 6.0 and about 7.3) come from a check outside the engine and are not tested.
const sum100 = millions((a, k) => k.tail_100_loss || 0).toFixed(2);
const sum200 = millions((a, k) => (a.value || 0) * k.tail_200_pct / 100).toFixed(1);
eq([assets.length, sum100, sum200], [12, "4.58", "13.2"], "c312 C: the sums of the 12 sample assets today, in millions");
once(why, "Why it is not summed: adding the figures assumes that every asset has its 1-in-100 year together, which nothing here supports. In a test with independent assets, the sum came out below the whole list's damage at one chance and above it at another.", "c312 C: the reason and the result");
once(why, "The test took the 12 sample assets today, on the maps that ship with the server, without the 90 m river maps (30 December 2026; money in millions, as the sample file names no currency).", "c312 C: what the test took");
once(why, `The assets' own 1-in-100 figures add up to ${sum100}; the list's yearly flood and cyclone damage reached once in 100 years, with each asset's years drawn independently and the worst of river, coast and cyclone counted for each asset, is about 6.0.`, "c312 C: at 1 in 100");
once(why, `At 1 in 200 the order turns: ${sum200} before rounding, against about 7.3.`, "c312 C: at 1 in 200");
once(why, "Independence is a test case, and a few assets decide the result. The test does not show the list's real 1-in-100 loss, how these assets' bad years go together, or how a sum would read on another list.", "c312 C: what it does not show");
eq(why.match(/ceiling|upper bound|worst case|estimate|\blab\b|\bL0\d\d\b/gi), null, "c312 C: not called a bound or an estimate, and no lab named");

// ---------------------------------------------------------------- D: the two cyclone fits
once(all, "| Damage at a 1-minute wind of 35 m/s, % of value: (c) |", "c312 D1: the 35 m/s column");
once(all, "| Damage at a 1-minute wind of 50 m/s, % of value: (c) |", "c312 D1: the 50 m/s column");
once(c301, "by 1.2 to 20 times at a 1-minute wind of 50 m/s", "c312 D1: c301's entry");
eq([times(all, "Damage at 35 m/s"), times(all, "Damage at 50 m/s")], [0, 0], "c312 D1: the old headers are gone");
once(all, "They are not 17 separate tests: the last twelve lie close together in the Virgin Islands and the Lesser Antilles. The count is a close one: Kingstown reads 1.011%, and Cockburn Town (0.9996%) and Bridgetown (0.989%) fall just short.", "c312 D2: how close the count is");
const towns = (all.match(/The 17 are (.*?)\. They are not 17 separate tests/)?.[1] || "").split(/, | and /);
eq([towns.length, new Set(towns).size], [17, 17], "c312 D2: 17 towns are named");

// ---------------------------------------------------------------- E: c306's entry
once(c306, "and mostly falls in Asia and Africa. In shallow water (0.5 m) it also rises by up to 24% in Oceania and 9% in Central and South America, and is the same in Europe. In deeper water it is up to 11% lower in Europe and up to 20% lower in Oceania.", "c312 E1: the other regions");
once(c306, "is industrial (it was a warehouse). For it, operations lost after a flood fall by about 94% to 96% outside a total loss, downtime after wind or fire rises by up to 5 times and heat days lost fall by a third.", "c312 E2: storage of renewable energies");
once(c306, "as its class does. Operations lost after wind or fire rise by up to 50 times where the type is a home. A home or care home in such a file loses its heat days lost figure altogether.", "c312 E2: a home in a file read by a new column");
once(c306, "\"Utilities\" counts only as the first word, or straight after water, electric, electricity, gas or public as the first word, so \"Villa, utilities included\" is not industrial.", "c312 E3: where \"Utilities\" counts");

// ---------------------------------------------------------------- H: the two lines on the methods read
once(all, "The disclosures and methodologies read before the bands were set include: the TCFD 2017 report and 2021 guidance, IFRS S2, British Land and Landsec (2026), NatWest (2025), the ECB's climate indicators technical annex, NGFS (2025), S&P Sustainable1, Moody's (Four Twenty Seven), Munich Re Location Risk Intelligence, Jupiter ClimateScore and the GFDRR ThinkHazard! classification.", "c312 H1: the list");
once(all, "days above 35 C (as Jupiter does) or a heat index of 39 C", "c312 H2: the heat threshold");
eq(times(all, "MSCI"), 0, "c312 H: not named in METHODOLOGY");

// ---------------------------------------------------------------- the CHANGELOG entry, and no em dash in any new text
const own = entry("why 1-in-100 figures are not summed (c312)");
ok(own.includes("no score, figure or text that the tool returns changes") && own.includes("says why the 1-in-100 event damage is not added up across assets"), "c312: the CHANGELOG entry");
eq([own, ...added].filter((s) => s.includes(EM_DASH)).map((s) => s.slice(0, 60)), [], "c312: no em dash in any new text");
