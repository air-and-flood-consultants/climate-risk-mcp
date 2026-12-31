// c257: where no single currency fits all the values and revenues of the located assets, no money total across assets, no
// value-weighted share and no largest event loss is given, and one line says why. Nothing is converted. Spec:
// Climate/specs/c257 (Test plan 1 to 13), with the orchestrator's conditions of 27 December 2026. The sets, lines and wants are
// written out by hand. "Bare" is the same list with plain numbers and no currency, which is screened as before c257.
import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import { PDFDocument, PDFArray, decodePDFRawStream } from "pdf-lib";
import { cleanAssets, mapHeaders, ALIASES } from "../../src/input.js";
import { readSum, sumCurrency, moneyMarks, mixedCurrencies, mixedNote, splitAsset, unreadSums, unreadNote, valuesFit } from "../../src/sums.js";
import { screenPortfolio, buildResult } from "../../src/screen.js";
import { toCsv, toXlsx, xlsxSheets, csvCell } from "../../src/exports.js";
import { buildPdf, makeDoc } from "../../src/report.js";
import { buildZip } from "../../src/zipexport.js";
import { reportText } from "../../src/text.js";
import { chartScenarios, chartTreemap, chartBubbles, DOWNTIME_NOTE } from "../../src/charts.js";
import { handleApi, serveExport } from "../../src/api.js";
import { Reader } from "../../src/grids.js";
import { HORIZONS, REPORT, LINKS } from "../../src/config.js";
import cardHtml from "../../src/app.generated.js";
import { fakeEnv } from "../env.mjs";
import { ok, eq, sample } from "./check.mjs";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const times = (hay, needle) => hay.split(needle).length - 1;
const codes = Intl.supportedValuesOf("currency");

// Real points of the sample portfolio, without their values and revenues.
const POINT = {
  london: { latitude: 51.5049, longitude: -0.0195, type: "Office", country: "United Kingdom" },
  houston: { latitude: 29.7355, longitude: -95.2700, type: "Industrial", country: "United States" },
  miami: { latitude: 25.7617, longitude: -80.1918, type: "Data centre", country: "United States" },
  rotterdam: { latitude: 51.952, longitude: 4.045, type: "Warehouse", country: "Netherlands" },
};
const at = (name, point, money = {}) => ({ name, ...POINT[point], ...money });
const screen = async (list, opts = {}) => buildResult(await screenPortfolio(list, fakeEnv(), opts), "2026-12-27");

// Every mixed result made below is also held to one rule: mixed.assets is the number of located assets that have a value or a
// revenue and no annual loss.
const counted = (full, what) => {
  if (!full.summary.mixed) return;
  const n = full.assets.filter((a) => a.location && (a.value || a.revenue) && Object.values(a.risk.per).every((k) => k.annual_loss === null)).length;
  eq(full.summary.mixed.assets, n, `c257 ${what}: mixed.assets is the number of assets with a figure and no annual loss`);
};

// ---------------- 1: the six rows of Step 0 (on main all six gave a total of 101000000)
const VIEW_GONE = ["high_value_share", "eal", "annual_loss", "ead_pct_of_value", "tail_largest"];
const VIEW_KEPT = ["counts", "high_or_above", "top_hazards", "mean_ead_pct", "downtime_days", "heat_lost_days"];
const PV_GONE = ["value_2050", "value_2100", "climate_value_2050", "climate_value_2100", "undiscounted_value_2050", "undiscounted_value_2100", "pct_2050", "pct_2100"];
function totalsGone(mixed, bare, what) {
  const [m, b] = [mixed.summary, bare.summary];
  eq([m.total_value, m.total_revenue], [null, null], `c257 ${what}: total_value and total_revenue`);
  eq([m.assets, m.located], [b.assets, b.located], `c257 ${what}: assets and located stay`);
  eq(Object.keys(m.by_horizon).length, 19, `c257 ${what}: 19 views`);
  for (const [h, view] of Object.entries(m.by_horizon)) {
    eq(Object.keys(view).sort(), [...VIEW_GONE, ...VIEW_KEPT].sort(), `c257 ${what} ${h}: the fields of a view`);
    eq(VIEW_GONE.map((k) => view[k]), VIEW_GONE.map(() => null), `c257 ${what} ${h}: ${VIEW_GONE.join(", ")}`);
    eq(VIEW_KEPT.map((k) => view[k]), VIEW_KEPT.map((k) => b.by_horizon[h][k]), `c257 ${what} ${h}: the kept fields are the bare list's`);
  }
  eq(Object.keys(m.pv).length, 6, `c257 ${what}: 6 scenarios`);
  for (const [k, p] of Object.entries(m.pv)) {
    eq(Object.keys(p).sort(), [...PV_GONE].sort(), `c257 ${what} ${k}: the fields of a scenario`);
    eq(PV_GONE.map((f) => p[f]), PV_GONE.map(() => null), `c257 ${what} ${k}: every present value and share`);
  }
}
const two = (a, b) => [at("A", "london", a), at("B", "houston", b)];
const bareTwo = await screen(two({ value: 1000000 }, { value: 100000000 }));
eq([bareTwo.full.summary.total_value, bareTwo.full.summary.by_horizon.today.high_value_share, bareTwo.full.summary.by_horizon.today.tail_largest.name, "mixed" in bareTwo.full.summary],
  [101000000, 99, "B", false], "c257 bare list: the total, the share and the largest event loss that main gives");
const ROWS = [
  [1, { value: "£1,000,000" }, { value: "¥100,000,000" }, ["£", "¥"]],
  [2, { value: "GBP 1,000,000" }, { value: "JPY 100,000,000" }, ["GBP", "JPY"]],
  [3, { value: "1000000", currency: "GBP" }, { value: "100000000", currency: "JPY" }, ["GBP", "JPY"]],
  [4, { value: "GBP 1,000,000" }, { value: "100,000,000" }, null],
  [5, { value: "$1,000,000" }, { value: "USD 100,000,000" }, null],
  [6, { value: "GBP 1,000,000" }, { value: "GBP 100,000,000" }, null],
];
let mixedTwo = null;
for (const [n, a, b, currencies] of ROWS) {
  const got = await screen(two(a, b));
  counted(got.full, `row ${n}`);
  if (currencies) {
    eq(got.full.summary.mixed, { currencies, assets: 0 }, `c257 row ${n}: mixed`);
    totalsGone(got.full, bareTwo.full, `row ${n}`);
    eq(got.full.assets.map((x) => x.risk), bareTwo.full.assets.map((x) => x.risk), `c257 row ${n}: each asset keeps its own figures`);
    mixedTwo ??= got;
  } else {
    eq(got.full.summary, bareTwo.full.summary, `c257 row ${n}: not mixed, so the summary is the bare list's`);
  }
}

// ---------------- 2: the table. Every mark, word and code the reader accepts has its set written out here.
const sumsText = read("src/sums.js").replace(/^export \{[^}]*\};?\s*$/m, "");
const inside = (intl) => new Function("Intl", `${sumsText}\nreturn { sumMark: sumMark, SUM_WORDS: SUM_WORDS, SUM_MARK: SUM_MARK };`)(intl);
const { sumMark, SUM_WORDS, SUM_MARK } = inside(Intl);
// Every text a fragment of the reader's pattern matches: characters, "?" after one or after a group, and (?:a|b) groups.
function expand(re) {
  let i = 0;
  const alt = () => { const out = seq(); while (re[i] === "|") { i++; out.push(...seq()); } return out; };
  const seq = () => {
    let acc = [""];
    while (i < re.length && re[i] !== "|" && re[i] !== ")") {
      let part;
      if (re.startsWith("(?:", i)) { i += 3; part = alt(); i++; }
      else if (re[i] === "\\") { part = [re[i + 1]]; i += 2; }
      else part = [re[i++]];
      if (re[i] === "?") { i++; part = ["", ...part]; }
      acc = acc.flatMap((a) => part.map((p) => a + p));
    }
    return acc;
  };
  return alt();
}
const written = SUM_MARK.slice(SUM_MARK.indexOf("\\p{Sc}|") + 7, SUM_MARK.indexOf("|(?!")).replaceAll("(?!\\p{L})", "");
const WORDS = [...new Set([...expand(SUM_WORDS), ...expand(written)])];
ok(WORDS.length > 110 &&["US$", "US $", "$US", "CN¥", "GH ₵", "F CFA", "kr.", "kroner", "CHW"].every((w) => WORDS.includes(w)), `c257 table: the reader's words and marks are walked (${WORDS.length})`);
const DOLLARS = "ARS AUD BBD BMD BND BSD BZD CAD CLP COP CUC CUP DOP FJD GYD HKD JMD KYD LRD MXN NAD NZD SBD SGD SRD TTD TWD USD UYU XCD CVE ZWL BRL MOP NIO TOP WST";
const HAND = [
  [DOLLARS, "$ dollar dollars"], ["ARS CLP COP CUC CUP DOP MXN PHP UYU", "peso pesos"], ["EGP FKP GBP GIP LBP SDG SHP SSP SYP", "£ pound pounds"], ["CNY JPY", "¥"],
  ["DKK ISK NOK SEK", "kr krona kronor kroner"], ["INR LKR MUR NPR PKR SCR", "Rs rupee rupees"], ["BIF CDF CHF DJF GNF KMF RWF XAF XOF XPF", "Fr franc francs"],
  ["XAF XOF", "CFA FCFA"], ["KPW KRW", "₩ won"], ["MDL RON", "lei leu"], ["AED MAD", "Dhs"], ["CRC SVC", "₡"], ["AZN TMT", "₼"], ["CAD NIO", "C$"], ["SAR SCR", "SR SRs"], ["VED VES", "VED"],
  ["EUR", "€ euro euros"], ["INR", "₹"], ["TRY", "₺ TL"], ["RUB", "₽"], ["ILS", "₪ NIS"], ["VND", "₫"], ["THB", "฿"], ["UAH", "₴ hrn"], ["NGN", "₦"], ["PHP", "₱"], ["PYG", "₲"], ["KZT", "₸"], ["MNT", "₮"],
  ["LAK", "₭"], ["GEL", "₾"], ["BDT", "৳"], ["GHS", "₵ GH₵"], ["PLN", "zł"], ["CZK", "Kč"], ["HUF", "Ft"], ["MYR", "RM"],
  ["BRL", "R$"], ["SGD", "S$ SG$"], ["TWD", "NT$ NTD"], ["HKD", "HK$ $HK"], ["CHF", "SFr"], ["IDR", "Rp"], ["KES", "KSh"], ["TZS", "TSh"], ["UGX", "USh"], ["AFN", "Afs"], ["PKR", "PRs"], ["NPR", "NRs"], ["MUR", "MRs"], ["RWF", "FRw"],
  ["USD", "US$ $US USN"], ["AUD", "A$ AU$ $AU"], ["CAD", "CA$ $CA CAN$ CDN$"], ["NZD", "NZ$ $NZ"], ["MXN", "MX$ MEX$"], ["BBD", "BDS$"], ["BMD", "BER$"], ["ARS", "ARG$"], ["COP", "COL$"],
  ["CNY", "CN¥ yuan RMB CNH"], ["JPY", "yen"], ["ZAR", "rand"], ["ALL", "lek"], ["BIF", "FBu"], ["NOK", "NKr"], ["DKK", "DKr"], ["GBP", "STG GGP JEP IMP"],
  ["CLF", "CLF"], ["COU", "COU"], ["MXV", "MXV"], ["UYI", "UYI"], ["UYW", "UYW"], ["BOV", "BOV"], ["CHE", "CHE"], ["CHW", "CHW"],
];
const ANY = ["R", "RLS", "SOM", "SUM"];
const norm = (m) => m.toUpperCase().replace(/[ .]/g, "");
const sorted = (set) => set.split(" ").sort().join(" ");
const hand = new Map(HAND.flatMap(([set, marks]) => marks.split(" ").map((m) => [norm(m), sorted(set)])));
const setOf = (m) => { const found = sumMark(m); return found ? sorted(found.codes.join(" ")) : null; };
const wantOf = (m) => (hand.has(norm(m)) ? hand.get(norm(m)) : ANY.includes(norm(m)) ? null : codes.includes(norm(m)) ? norm(m) : "no row");
eq(WORDS.filter((m) => setOf(m) !== wantOf(m)).map((m) => [m, setOf(m), wantOf(m)]), [], "c257 table: [mark, set, want] for every word and mark that differs");
eq(WORDS.filter((m) => readSum(`${m} 1200`) !== 1200), [], "c257 table: the reader accepts every one of them");
eq([...hand.keys()].filter((k) => !WORDS.some((w) => norm(w) === k) && !/\p{Sc}/u.test(k)), [], "c257 table: no row here that the reader does not read");
const SIGNS = Array.from({ length: 0x10000 }, (_, i) => String.fromCharCode(i)).filter((c) => /\p{Sc}/u.test(c));
ok(SIGNS.length > 40, `c257 table: ${SIGNS.length} currency signs walked`);
eq(SIGNS.filter((c) => setOf(c) !== (hand.get(norm(c.normalize("NFKC"))) ?? null)), [], "c257 table: every other currency sign says nothing");
eq(codes.filter((c) => setOf(c) !== (hand.get(c) ?? c)), [], "c257 table: every code on the runtime's list is itself");
eq([setOf("XYZ"), setOf("￥"), setOf("₨")], [null, "CNY JPY", sorted("INR LKR MUR NPR PKR SCR")], "c257 table: a code not on the list says nothing; NFKC forms are read");
const noList = inside({});
eq([noList.sumMark("USD"), noList.sumMark("€").name, noList.sumMark("CNH").name, noList.sumMark("CHW").name], [null, "EUR", "CNY", "CHW"], "c257 table: with no list a plain code says nothing");

// ---------------- 2b: the runtime's own list, and the codes named in the reader, by currency name
const names = new Intl.DisplayNames(["en"], { type: "currency" });
const BY_WORD = { dollar: "$", peso: "pesos", pound: "£", franc: "Fr", rupee: "Rs", leu: "lei", dirham: "Dhs", colon: "₡", krone: "kr", krona: "kr", won: "₩", yuan: "¥", yen: "¥" };
const gaps = [];
for (const code of new Set([...codes, ...WORDS.filter((w) => /^[A-Z]{3}$/.test(w))])) {
  const name = names.of(code).normalize("NFD").replace(/\p{M}/gu, "");
  for (const [word, mark] of Object.entries(BY_WORD)) {
    if (!new RegExp(`\\b${word}\\b`, "i").test(name)) continue;
    if (!(setOf(code) ?? "").split(" ").some((c) => setOf(mark).split(" ").includes(c))) gaps.push(`${code} ${name}`);
  }
}
eq(gaps.map((g) => g.slice(0, 3)).sort(), ["CHW", "UYI"], `c257 names: only the two units of account fall outside their word's set: ${gaps.join("; ")}`);
const one = (value, currency) => cleanAssets([{ name: "A", value, ...(currency !== undefined && { currency }) }]).assets[0];
const mix = (...list) => mixedCurrencies(list.map((v) => (typeof v === "string" ? one(v) : v)));
eq([mix("₡1000", "SVC 1000"), mix("$1000", "CVE 1000"), mix("1000 dollars", "ZWL 1000"), mix("₼1000", "TMT 1000")], [null, null, null, null], "c257: colón with SVC, $ with CVE, dollars with ZWL, ₼ with TMT");

// ---------------- 4: pairs
for (const [a, b] of [["$1000", "USD 1000"], ["$1000", "A$1000"], ["$1000", "CAD 1000"], ["$1000", "1000 pesos"], ["¥1000", "CN¥1000"], ["1000 kr", "SEK 1000"], ["R 1000", "€1000"], ["1000", "GBP 1000"]]) {
  eq(mix(a, b), null, `c257 pair ${a} and ${b}: not mixed`);
}
for (const [a, b] of [["$1000", "£1000"], ["$1000", "€1000"], ["$1000", "¥1000"], ["CLF 1000", "CLP 1000"]]) ok(mix(a, b) !== null, `c257 pair ${a} and ${b}: mixed`);
// A riyal or rupee "SR" beside "$" is mixed; only SR followed by $ is the Surinamese dollar (code review rounds 0 and 1).
eq(mix("SR 1000", "$1000"), { currencies: ["SR", "$"], assets: 0 }, "c257: SR beside $ is mixed");
eq([mix("SR 1000", "1000 SRs"), mix("SR 1000", "SAR 1000"), mix("SR 1000", "SCR 1000")], [null, null, null], "c257: SR with SRs, SAR or SCR is not mixed");
eq([mix("SR$ 1,200", "SR$ 5,000"), mix("SR$ 1,200", "SRD 1000"), mix("1,200 sr$", "$1000"), mix(one("1000", "SR$"), "SRD 1000")], [null, null, null, null], "c257: SR$ alone, with SRD or $, is not mixed");
eq([one("SR$ 1,200").value_currency, one("$1,200", "SR$").value_currency, one("$ 1,200 SR").value_currency], ["SRD", "SRD", "$ SR"], "c257: SR$ is written SRD; a $ and an SR apart are two marks");
eq(mix("SR$ 1,200", "SR 1000"), { currencies: ["SRD", "SR"], assets: 0 }, "c257: SR$ beside SR is mixed");
ok(mix("SR$ 1,200", "USD 1000") !== null && mix("SR 1000", "USD 1000") !== null, "c257: SR$ and SR beside USD are mixed");

// ---------------- 5: which currencies are named
eq(mix("£1", "¥1", "€1"), { currencies: ["£", "¥", "EUR"], assets: 0 }, "c257: three currencies, all named");
eq(mix("$1", "AUD 1", "1 pesos"), { currencies: ["AUD", "pesos"], assets: 0 }, "c257: $ fits each of the other two, and the file is mixed");
eq(mix("£1", "GBP 1", "EUR 1").currencies, ["GBP", "EUR"], "c257: a shared mark is left out where one of its currencies is named by itself");
const seven = mix("GBP 1", "EUR 1", "JPY 1", "CHF 1", "SEK 1", "INR 1", "BRL 1", "ZAR 1");
eq(seven.currencies, ["GBP", "EUR", "JPY", "CHF", "SEK", "INR", "others"], "c257: at most six, then others");
const MIDDLE = "), so no money total, value-weighted share or largest event loss is given across the assets. ";
const END = ", in the currency given for them. For totals, give every figure in one currency.";
const line = (list, n) => "The figures are in more than one currency (" + list + MIDDLE + (n === 0 ? "Each asset's own money figures stay" :
  (n === 1 ? "1 asset has a value and a revenue that no single currency fits, so it has" : `${n} assets have a value and a revenue that no single currency fits, so they have`) +
  " no annual loss or present value in money. All other money figures of each asset stay") + END;
eq(mixedNote(mix("£1", "¥1", "€1")), line("£, ¥ and EUR", 0), "c257: the line for three currencies");
eq(mixedNote(seven), line("GBP, EUR, JPY, CHF, SEK, INR and others", 0), "c257: the line for more than six");

// ---------------- 6: only the located assets and only the figures read
const gbp = [at("A", "london", { value: "GBP 1000" }), at("B", "houston", { value: "GBP 2000" })];
const noValue = await screen([...gbp, at("C", "miami", { currency: "EUR" })]);
const notFound = await screen([...gbp, { name: "D", address: "1 Nowhere Street", value: "EUR 5" }], { search: false });
eq([notFound.full.summary.assets, notFound.full.summary.located], [3, 2], "c257: the fourth list has an asset that is not located");
eq([noValue.full.summary.mixed, noValue.full.summary.total_value, noValue.full.assets[2].value_currency], [undefined, 3000, undefined], "c257: a EUR asset with no value makes no mix");
eq([notFound.full.summary.mixed, notFound.full.summary.total_value, notFound.full.assets[2].value_currency], [undefined, 3000, "EUR"], "c257: a EUR asset that is not located makes no mix");
const andNone = await screen([...two({ value: "£1000" }, { value: "¥1000" }), at("C", "miami")]);
eq(andNone.full.summary.mixed, { currencies: ["£", "¥"], assets: 0 }, "c257: a mixed list with one more asset with no value is still mixed");
counted(andNone.full, "with an asset with no value");

// ---------------- 7: the revenues differ, the values are all GBP: the value totals stay (c265), the revenue ones are gone
const VALUE_VIEW = ["high_value_share", "eal", "ead_pct_of_value", "tail_largest"], VALUE_PV = ["pct_2050", "pct_2100"];
function revenueTotalsGone(mixed, bare, what) {
  const [m, b] = [mixed.summary, bare.summary];
  ok(b.total_value > 0, `c257 ${what}: the bare list has a total`);
  eq([m.total_value, m.total_revenue, m.assets, m.located], [b.total_value, null, b.assets, b.located], `c257 ${what}: total_value stays, total_revenue goes`);
  eq(Object.keys(m.by_horizon).length, 19, `c257 ${what}: 19 views`);
  for (const [h, view] of Object.entries(m.by_horizon)) {
    eq(view.annual_loss, null, `c257 ${what} ${h}: annual_loss`);
    eq([...VALUE_VIEW, ...VIEW_KEPT].map((k) => view[k]), [...VALUE_VIEW, ...VIEW_KEPT].map((k) => b.by_horizon[h][k]), `c257 ${what} ${h}: the value figures and the kept fields are the bare list's`);
  }
  eq(Object.keys(m.pv).length, 6, `c257 ${what}: 6 scenarios`);
  for (const [k, p] of Object.entries(m.pv)) {
    eq(PV_GONE.filter((f) => !VALUE_PV.includes(f)).map((f) => p[f]), Array(6).fill(null), `c257 ${what} ${k}: every present value in money`);
    eq(VALUE_PV.map((f) => p[f]), VALUE_PV.map((f) => b.pv[k][f]), `c257 ${what} ${k}: the two shares of value`);
  }
}
const revs = two({ value: "GBP 1,000,000", revenue: "GBP 100,000" }, { value: "GBP 2,000,000", revenue: "JPY 200,000" });
const revMixed = (await screen(revs)).full;
const revBare = (await screen(two({ value: 1000000, revenue: 100000 }, { value: 2000000, revenue: 200000 }))).full;
eq(revMixed.summary.mixed, { currencies: ["GBP", "JPY"], assets: 1 }, "c257: revenues in two currencies");
revenueTotalsGone(revMixed, revBare, "revenues only");
counted(revMixed, "revenues only");
for (const [i, a] of revMixed.assets.entries()) eq(Object.values(a.risk.per).map((k) => k.eal), Object.values(revBare.assets[i].risk.per).map((k) => k.eal), `c257 revenues only: ${a.name}'s eal is as before`);

// ---------------- 8: one asset, two currencies
const SIX = ["value_2050", "value_2100", "climate_value_2050", "climate_value_2100", "undiscounted_value_2050", "undiscounted_value_2100"];
const FIVE = [
  ["£1,000,000", "€500,000", 1000000, 500000, false, true],
  ["£1,200 USD", null, 1200, null, true, true],
  ["£1,200 USD", "500", 1200, 500, false, true],
  ["£1,000,000", "500,000", 1000000, 500000, true, false],
  ["$1,000,000", "CAD 500,000", 1000000, 500000, true, false],
];
for (const [value, revenue, v, r, kept, isMixed] of FIVE) {
  const what = `${value} with ${revenue ?? "no revenue"}`;
  const got = (await screen([at("A", "houston", { value, revenue })])).full, bare = (await screen([at("A", "houston", { value: v, revenue: r })])).full;
  const [a, b] = [got.assets[0], bare.assets[0]];
  eq([a.value, a.revenue, !!got.summary.mixed, splitAsset(a)], [v, r, isMixed, !kept], `c257 ${what}: the figures, the file and the asset`);
  counted(got, what);
  ok(b.risk.per.today.eal > 0 && b.risk.per.today.tail_100_loss > 0, `c257 ${what}: the point has damage and an event loss`);
  eq([Object.keys(a.risk.per).length, Object.keys(a.risk.pv).length], [19, 6], `c257 ${what}: 19 views and 6 scenarios`);
  if (kept) { eq(a.risk, b.risk, `c257 ${what}: annual loss and present values are as before`); continue; }
  eq(Object.values(a.risk.per).map((k) => k.annual_loss), HORIZONS.map(() => null), `c257 ${what}: no annual loss in any view`);
  eq(Object.values(a.risk.pv).flatMap((p) => SIX.map((f) => p[f])), Array(36).fill(null), `c257 ${what}: no present value in money`);
  for (const f of ["eal", "disruption", "tail_100_loss", "ead_pct", "downtime_days", "ops_loss_pct"]) {
    eq(Object.values(a.risk.per).map((k) => k[f]), Object.values(b.risk.per).map((k) => k[f]), `c257 ${what}: ${f} is as before`);
  }
  eq(Object.values(a.risk.pv).map((p) => [p.damage_pct_2050, p.undiscounted_pct_2100]), Object.values(b.risk.pv).map((p) => [p.damage_pct_2050, p.undiscounted_pct_2100]), `c257 ${what}: the percentages are as before`);
}
const split = (name, point) => at(name, point, { value: "£1,000,000", revenue: "€500,000" });
eq((await screen(two({ value: "£1,000,000" }, { value: "¥100,000,000" }))).text.split("\n")[1], line("£ and ¥", 0), "c257: the line, no asset split");
eq((await screen([split("A", "houston")])).full.summary.mixed, { currencies: ["£", "EUR"], assets: 1 }, "c257: one asset split");
// the values of these are all in pounds, so the line is c265's; with values that differ it is c257's, for 1 and 3 such assets
const KEPT_MIDDLE = "). Totals (in the currency of the values) and shares of value and damage can be given. Totals that add the revenues (annual loss, present value in money) cannot, as the revenues do not all fit that currency. ";   // c314: these values are in £
const keptLine = (list, n) => line(list, n).replace(MIDDLE, KEPT_MIDDLE).replace(". For totals,", ". For all totals,");
eq((await screen([split("A", "houston")])).text.split("\n")[1], keptLine("£ and EUR", 1), "c257: the line, one asset split");
const threeSplit = await screen([split("A", "houston"), split("B", "london"), split("C", "miami")]);
eq(threeSplit.text.split("\n")[1], keptLine("£ and EUR", 3), "c257: the line, three assets split");
counted(threeSplit.full, "three split");
const yen = at("D", "rotterdam", { value: "¥1,000,000" });
eq((await screen([split("A", "houston"), yen])).text.split("\n")[1], line("£, EUR and ¥", 1), "c257: the line, one asset split, values that differ");
eq((await screen([split("A", "houston"), split("B", "london"), at("C", "miami", { value: "¥1,000,000", revenue: "€500,000" })])).text.split("\n")[1], line("£, EUR and ¥", 3), "c257: the line, three assets split, values that differ");

// ---------------- 9: the column, in both copies of the mapper
const app = read("src/app.html");
const fnSrc = (name) => (app.match(new RegExp(`^  function ${name}\\(.*\\}$`, "m")) || app.match(new RegExp(`^  function ${name}\\([^]*?^  \\}$`, "m")) || [""])[0];
const piece = (app.match(/^  var ALIASES = [^]*?^  function takeRows\([^]*?^  \}$/m) || [""])[0];
const S = { upload: {} };
const card = new Function("S", "render", "esc", "CFG", "unreadSums", "unreadNote", "readSum", "moneyMarks", "mixedCurrencies", "mixedNote", "valuesFit",
  `${piece}\n${fnSrc("uploadHtml")}\nreturn { mapHeaders: mapHeaders, takeRows: takeRows, uploadHtml: uploadHtml, ALIASES: ALIASES };`)(
  S, () => {}, (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;"),
  { maxAssets: 250, maxGeocode: 25 }, unreadSums, unreadNote, readSum, moneyMarks, mixedCurrencies, mixedNote, valuesFit);
eq(card.ALIASES.currency, ALIASES.currency, "c257: the two copies hold the same names");
for (const h of ["Currency", "Currency code", "LocCurrency", "currency_code", "CURRENCY"]) {
  eq([mapHeaders(["name", "value", h]).currency, card.mapHeaders(["name", "value", h]).currency], [2, 2], `c257: "${h}" is the currency column in both copies`);
}
const col = (value, currency) => moneyMarks({ value, currency }).value_currency;
eq([col("$1,000", "CAD"), col("£1,000", "USD"), col("1,000", "British pounds"), col("£1,200 USD"), col("1,000", "£ USD"), col("$1,000", "£ USD"), col(1000, "Euro"), col("$1,000", "pesos")],
  ["CAD", "£", undefined, "£ USD", "£ USD", "$", "EUR", "pesos"], "c257: the figure's mark and the column's");
ok(mix("£1,200 USD") !== null, "c257: one figure in two currencies makes the file mixed");
eq(moneyMarks({ value: "£1,000", revenue: "2,000", currency: "JPY" }), { value_currency: "£", revenue_currency: "JPY" }, "c257: one column serves both figures");
eq(moneyMarks({ value: "1.2m", revenue: "", currency: "JPY" }), {}, "c257: a figure that is not read has no mark, whatever the column says");

// ---------------- 10: the round trip
const everyName = [...new Set([...WORDS, ...SIGNS, ...codes].map((m) => sumMark(m)?.name).filter(Boolean))];
eq(everyName.filter((n) => sumCurrency(1200, n) !== n), [], "c257: every mark the engine writes, read as a cell, gives itself");
eq(sumCurrency(1200, "£ USD"), "£ USD", "c257: and so do two marks");
const bad = [{ x: 1 }, ["GBP"], "G".repeat(100), "<b>", "GBP ".repeat(20), 5, true];
eq(bad.map((value_currency) => moneyMarks({ value: 1000, value_currency })), bad.map(() => ({})), "c257: a malformed value_currency is ignored");

const mixedList = [at("A", "london", { ref: "A", value: "£1,000,000", revenue: "€500,000" }), at("B", "houston", { ref: "B", value: "¥100,000,000" })];
const mixed = await screen(mixedList);
const oneList = [at("A", "london", { ref: "A", value: 1000000, revenue: 500000 }), at("B", "houston", { ref: "B", value: 100000000 })];
const bare = await screen(oneList);
eq([mixed.full.assets.map((a) => [a.value_currency, a.revenue_currency]), mixed.full.summary.mixed], [[["£", "EUR"], ["¥", undefined]], { currencies: ["£", "EUR", "¥"], assets: 1 }], "c257: the list the outputs are read on");
const noteOf = (full) => (full.summary.mixed ? mixedNote(full.summary.mixed, full.summary.total_value != null) : "(no line)");   // so that a missing mix fails, and the rest is still run
const NOTE = noteOf(mixed.full);
eq(NOTE, line("£, EUR and ¥", 1), "c257: its line");

const exportSrc = fnSrc("exportAs");
const click = async (result) => {
  const state = { exp: { busy: null, url: {}, status: "", error: false }, result }, bodies = {};
  const exportAs = new Function("S", "renderResult", "captureMap", "api", "host", "MIME", `${exportSrc}\nreturn exportAs;`)(state, () => {},
    () => Promise.resolve(null), (path, body) => { bodies[body.format] = JSON.parse(JSON.stringify(body)); return Promise.resolve({ url: "u", filename: "f" }); }, { download: () => {} }, {});
  for (const fmt of ["csv", "xlsx", "pdf", "zip"]) { exportAs(fmt); await new Promise((r) => setTimeout(r, 5)); }
  return bodies;
};
const bodies = await click(mixed.full);
eq(bodies.csv.assets.map((a) => [a.value_currency, a.revenue_currency]), [["£", "EUR"], ["¥", undefined]], "c257 card: a download sends both keys");

const unzip = (bytes) => {
  const b = Buffer.from(bytes), files = {};
  let eo = b.length - 22; while (b.readUInt32LE(eo) !== 0x06054b50) eo--;
  let off = b.readUInt32LE(eo + 16);
  for (let k = 0; k < b.readUInt16LE(eo + 10); k++) {
    const m = b.readUInt16LE(off + 10), cs = b.readUInt32LE(off + 20), nl = b.readUInt16LE(off + 28), lo = b.readUInt32LE(off + 42);
    const name = b.toString("utf8", off + 46, off + 46 + nl), ds = lo + 30 + b.readUInt16LE(lo + 26) + b.readUInt16LE(lo + 28);
    files[name] = m === 8 ? inflateRawSync(b.subarray(ds, ds + cs)) : b.subarray(ds, ds + cs);
    off += 46 + nl + b.readUInt16LE(off + 30) + b.readUInt16LE(off + 32);
  }
  return files;
};
const plain = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const cells = (xml) => [...xml.matchAll(/<c r="[A-Z]+\d+"[^>]*?(?:\/>|>([\s\S]*?)<\/c>)/g)].map((c) => plain((c[1] || "").match(/<(?:v|t)[^>]*>([\s\S]*?)<\/(?:v|t)>/)?.[1] ?? ""));
const pagesOf = async (bytes) => {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((p) => {
    const c = p.node.Contents();
    const streams = c instanceof PDFArray ? c.asArray().map((r) => doc.context.lookup(r)) : [c];
    const body = streams.map((s) => Buffer.from(decodePDFRawStream(s).decode()).toString("latin1")).join("\n");
    return [...body.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)].map((m) => Buffer.from(m[1], "hex").toString("latin1"));
  });
};
const env = fakeEnv();
const download = async (body) => {
  const res = await handleApi("/api/export", new Request("https://x/api/export", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), env, "https://x");
  const j = await res.json();
  const [, id, ext] = j.url.match(/\/export\/([^.]+)\.(\w+)$/);
  return new Uint8Array(await (await serveExport(id, ext, env)).arrayBuffer());
};
// WinAnsi's pound, yen and euro as latin1 reads them back from the page
const winAnsi = (s) => s.replace(/€/g, "\u0080");
const got = {};
for (const fmt of ["csv", "xlsx", "pdf", "zip"]) got[fmt] = await download(bodies[fmt]);
const csv = Buffer.from(got.csv).toString("utf8");
const book = unzip(got.xlsx);
const summarySheet = book["xl/worksheets/sheet1.xml"].toString("utf8");
const pdfPages = await pagesOf(got.pdf);
const zipped = unzip(got.zip);
const readme = zipped[Object.keys(zipped).find((f) => f.endsWith("/README.txt"))].toString("utf8");
const joined = (page) => page.join(" ").replace(/\s+/g, " ");
eq([times(csv, csvCell(NOTE)), times(cells(summarySheet).join("\n"), NOTE), times(joined(pdfPages[0]), winAnsi(NOTE)), times(readme, NOTE)], [1, 1, 1, 1],
  "c257 downloads, made through /api/export from the card's bodies: the line once in the CSV, the workbook, page 1 of the PDF and the ZIP's README");

// ---------------- 11: what each place prints, mixed and not
// 1,000,000 + 100,000,000 is the sum that must appear nowhere
const everywhere = [csv, ...Object.values(book).map((b) => b.toString("utf8")), pdfPages.map(joined).join("\n"), readme, mixed.text, JSON.stringify(mixed.compact), reportText(mixed.full)];
eq(everywhere.map((t) => times(t, "101,000,000") + times(t, "101000000")), everywhere.map(() => 0), "c257: the sum of the two currencies is in no output");

// CSV: per-asset cells as before, empty for the split asset
function parseCsv(s) {                                   // CRLF as toCsv writes it; "" inside quotes
  const rows = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (ch !== "\r") cell += ch;
  }
  return rows;
}
const assetCells = (text, ref, name) => {
  const rows = parseCsv(text.replace(/^\uFEFF/, "")), i = rows[0].indexOf(name);
  return [...new Set(rows.filter((r) => r[0] === ref).map((r) => r[i]))];
};
const bareCsv = toCsv(bare.full, LINKS.exportFooter);
for (const h of ["Annual loss", "PV of losses to 2050", "Undiscounted losses to 2100"]) eq(assetCells(toCsv(mixed.full, ""), "A", h), [""], `c257 CSV: ${h} is empty for the split asset`);
ok(assetCells(csv, "A", "Expected annual damage (value)").every((c) => c !== "") && assetCells(csv, "B", "Annual loss").every((c) => c !== ""), "c257 CSV: its damage, and the other asset's annual loss, stay");
eq(times(bareCsv, "more than one currency"), 0, "c257 CSV: no line in a file that is not mixed");

// Excel: Summary
// a sheet's rows, each cell at its column's place (an empty cell with no style is not written)
const column = (letters) => [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
const sheetRows = (xml) => [...xml.matchAll(/<row r="\d+"[^>]*>([\s\S]*?)<\/row>/g)].map((m) => {
  const row = [];
  for (const c of m[1].matchAll(/<c r="([A-Z]+)\d+"[^>]*?(?:\/>|>([\s\S]*?)<\/c>)/g)) row[column(c[1])] = plain((c[2] || "").match(/<(?:v|t)[^>]*>([\s\S]*?)<\/(?:v|t)>/)?.[1] ?? "");
  return Array.from(row, (x) => x ?? "");
});
const sum = sheetRows(summarySheet);
const bareBook = unzip(await toXlsx(bare.full, LINKS.exportFooter)), bareSum = sheetRows(bareBook["xl/worksheets/sheet1.xml"].toString("utf8"));
eq([cells(summarySheet).filter((c) => c === "n/a").length, cells(bareBook["xl/worksheets/sheet1.xml"].toString("utf8")).filter((c) => c.startsWith("n/a")).length], [5 * 19 + 8 * 6, 0],
  "c257 Excel: 143 cells say n/a in a mixed file, none in the bare one");
ok(!sum[1][0].includes("total value") && bareSum[1][0].includes("total value 101,000,000"), "c257 Excel: no total in the subtitle");
const noteAt = sum.findIndex((r) => r[0] === NOTE);
ok(noteAt > 0 && sum[noteAt - 1][0].startsWith("Damage and disruption are expected annual figures"), "c257 Excel: the line is a paragraph straight under the basis note");
eq([sum.some((r) => String(r[0]).startsWith("Largest 1-in-100")), bareSum.some((r) => String(r[0]).startsWith("Largest 1-in-100"))], [false, true], "c257 Excel: no largest event row");
const viewRows = sum.filter((r) => HORIZONS.some((h) => h.label === r[0]));
eq([viewRows.length, viewRows.filter((r) => [7, 8, 9, 10, 13].some((i) => r[i] !== "n/a")).length], [19, 0], "c257 Excel: the five withheld columns of the views");
const pvRows = sum.filter((r) => r.length === 10 && /^(SSP|RCP)/.test(r[0]) && r[1] !== "Family");
eq([pvRows.length, pvRows.filter((r) => r.slice(2).some((c) => c !== "n/a")).length], [6, 0], "c257 Excel: the eight withheld columns of the scenarios");
const vr = xlsxSheets(mixed.full, "").find((s) => s.name === "Value at risk");
const vrRows = sheetRows(vr.xml), vrAt = (label) => vrRows[0].findIndex((h) => h.startsWith(label));
eq([vrRows[1][vrAt("Annual loss today")], vrRows[1][vrAt("PV to 2050")], vrRows[2][vrAt("Annual loss today")] !== ""], ["", "", true], "c257 Excel, Value at risk: empty for the split asset, kept for the other");

// PDF
const pdfBare = await pagesOf(await buildPdf({ result: bare.full, image: null, reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: LINKS.pdfFooter }));
eq([pdfPages[0].filter((s) => s === "n/a").length, pdfBare[0].filter((s) => s === "n/a").length], [14, 0], "c257 PDF: n/a in the two money columns of the seven views");
eq([pdfPages[0].filter((s) => s === "-").length, joined(pdfPages[0]).includes("Present value of losses"), joined(pdfBare[0]).includes("Present value of losses"), joined(pdfBare[0]).includes("more than one currency")],
  [0, false, true, false], "c257 PDF: no dash where a total was, and the line in place of the present value paragraph");
ok(joined(pdfPages.flat()).includes("no money total: more than one currency") && !joined(pdfPages.flat()).includes("bubble size = value"), "c257 PDF: the charts are in % of value");
ok(joined(pdfBare.flat()).includes("Expected annual loss by scenario") && joined(pdfBare.flat()).includes("bubble size = value"), "c257 PDF: and in money for the bare list");

// PDF: the signs its font cannot draw are written as codes, and no name the table can write comes out as "?"
for (const [mark, words] of [["₩", "KPW or KRW"], ["₡", "CRC or SVC"], ["₼", "AZN or TMT"]]) {
  const result = (await screen(two({ value: `${mark}1,000,000` }, { value: "GBP 1,000" }))).full;
  eq([result.summary.mixed?.currencies, result.assets[0].value_currency], [[mark, "GBP"], mark], `c257 ${words}: the stored mark stays the sign`);
  const text = joined((await pagesOf(await buildPdf({ result, image: null, reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: LINKS.pdfFooter })))[0]);
  const want = line(`${words} and GBP`, 0);
  eq([noteOf(result), times(text, want)], [want, 1], `c257 ${words}: the PDF's page 1 has the line with the codes, and no "?" in it`);
}
const doc = await makeDoc({ result: bare.full, reportId: "TESTTESTTESTTEST", info: REPORT });
eq(everyName.concat("others").map((n) => mixedNote({ currencies: [n, "GBP"], assets: 0 })).filter((t) => doc.clean(t) !== t), [], `c257 PDF: the line draws whole for each of the ${everyName.length} names`);

// ZIP README, the short summary and the compact result
eq(times(readme, "more than one currency"), 1, "c257 ZIP README: once");
eq([times(mixed.text, NOTE), /Expected annual damage|Present value of expected losses/.test(mixed.text)], [1, false], "c257 short summary: the line, and no money across assets");
eq([times(bare.text, "more than one currency"), /Expected annual damage/.test(bare.text), /Present value of expected losses/.test(bare.text)], [0, true, true], "c257 short summary: the bare list's is as before");
eq([times(mixed.compact.note, NOTE), mixed.compact.summary.total_value, Object.values(mixed.compact.summary.present_value_of_losses).flatMap(Object.values).every((v) => v === null),
  times(bare.compact.note, "currency (")], [1, null, true, 0], "c257 compact result: the note gains the line");

// Text report
const report = reportText(mixed.full), bareReport = reportText(bare.full);
eq([times(report, NOTE), report.includes("Annual loss incl. disruption"), report.includes("Value at High or above"), report.includes("Present value of expected losses"), report.includes("Largest 1-in-100")],
  [1, false, false, false, false], "c257 text report: the line, and no money column or sentence across assets");
eq([bareReport.includes("Annual loss incl. disruption"), bareReport.includes("Value at High or above"), bareReport.includes("Largest 1-in-100"), times(bareReport, "more than one currency")], [true, true, true, 0], "c257 text report: the bare list's is as before");
ok(report.includes("1-in-100 event damage today") && report.includes("| Annual loss |"), "c257 text report: the assets table keeps each asset's figures");
const SOME = "of 2 located assets have a value: for the others, any annual loss is disruption only and includes no damage.";
const NONE = "No located asset has a value: any annual loss here is disruption only and includes no damage.";
const someText = async (a, b) => reportText((await screen(two(a, b))).full);
// a revenue-only asset in pounds beside a yen value: mixed, one of two with a value, and the value totals stay (c265)
eq(times(await someText({ value: "¥1,000" }, { revenue: "£500" }), "1 of 2 located assets have a value: in the table below, value at High or above, expected annual damage and damage % of value cover those only. For the others, any annual loss is disruption only and includes no damage."), 1,
  "c257 text report: c265's sentence where some have a value and the value totals stay");
// and beside a yen revenue, a pound value and a value of the two: no value totals, c257's short sentence
eq(times(await someText({ value: "£1,200 USD" }, { revenue: "£500" }), `1 ${SOME}`), 1, "c257 text report: the short sentence where some have a value");
eq(times(await someText({ revenue: "¥1,000" }, { revenue: "£500" }), NONE), 1, "c257 text report: and where none has one");
eq(times(await someText({ value: "£1,000" }, { revenue: "£500" }), "1 of 2 located assets have a value: in the table below, value at High or above"), 1, "c257 text report: main's sentence for a file that is not mixed");
eq(times(await someText({ revenue: "£1,000" }, { revenue: "£500" }), "No located asset has a value: the money figures here"), 1, "c257 text report: main's other sentence");

// Charts, as the card and the PDF draw them
const items = (c) => c.items.filter((i) => i.t === "circle").map((i) => i.r);
eq([chartScenarios(mixed.full, "ssp").title, chartScenarios(mixed.full, "ssp").subtitle], ["Average expected damage by scenario", "Mean across assets, % of value a year (no money total: more than one currency)"], "c257 lines chart");
eq([chartTreemap(mixed.full, "ssp585_2050").title, chartTreemap(mixed.full, "ssp585_2050").subtitle.includes("tile size = damage % of value")], ["Where the expected damage is", true], "c257 tiles chart");
const bubbles = chartBubbles(mixed.full, "ssp585_2050");
eq([new Set(items(bubbles)).size, bubbles.subtitle.endsWith(": colour = overall score"), new Set(items(chartBubbles(bare.full, "ssp585_2050"))).size], [1, true, 2], "c257 bubbles: one size");
ok(bubbles.items.some((i) => i.tip && i.tip.includes("value ")), "c257 bubbles: each asset's tip keeps its own value");

// ---------------- 12: the card
const page = (header, rows) => { S.upload = {}; card.takeRows([header, ...rows], "file.csv"); return card.uploadHtml(); };
const HEAD = ["name", "latitude", "longitude", "value"];
const rawMixed = page(HEAD, [["A", "51.5", "0", "£1,000,000"], ["B", "35", "139", "¥100,000,000"]]);
eq(times(rawMixed, "The figures are in more than one currency (£ and ¥)"), 1, "c257 card: the upload box says so from the raw rows");
const COLUMN = "Currency comes from <em>Currency</em>. It is used for a figure with no currency mark of its own, or with a mark that several currencies share. Write a code or a sign, such as GBP or £. Nothing is converted.";
const byColumn = page([...HEAD, "Currency"], [["A", "51.5", "0", "1000000", "GBP"], ["B", "35", "139", "100000000", "JPY"]]);
eq([times(byColumn, "more than one currency (GBP and JPY)"), times(byColumn, COLUMN), times(byColumn, "currency ← Currency")], [1, 1, 1], "c257 card: a Currency column of two, with the column's hint");
const oneCurrency = page([...HEAD, "Currency"], [["A", "51.5", "0", "1000000", "GBP"], ["B", "51", "1", "£5", ""]]);
eq([times(oneCurrency, "more than one currency"), times(oneCurrency, COLUMN)], [0, 1], "c257 card: none for one currency");
eq([times(page(HEAD, [["A", "51.5", "0", "1000000"]]), "Currency comes from"), times(rawMixed, "Currency comes from")], [0, 0], "c257 card: no column hint without a column");
const long = `Currency${"_".repeat(60)}`;
const cut = page([...HEAD, long], [["A", "51.5", "0", "5", "GBP"]]);
ok(cut.includes(`style="overflow-wrap:anywhere">Currency comes from <em>${long.slice(0, 40)}</em>.`), "c257 card: the header is cut to 40 characters and can wrap");
S.upload.headers = [...HEAD, "<b>x</b>"];
const tagged = card.uploadHtml();
ok(tagged.includes("Currency comes from <em>&lt;b&gt;x&lt;/b&gt;</em>.") && !tagged.includes("<b>x</b>"), "c257 card: a header with a tag in it is escaped");

const FNS = ["esc", "whyNot", "chip", "chipLabel", "horizon", "scenLabel", "fmtN", "fmtP", "fmtD", "hz", "sortedAssets", "summaryHtml", "tableHtml", "sizeBasis"];
const cardFn = (name) => (cardHtml.match(new RegExp(`^  function ${name}\\(.*\\}$`, "m")) || cardHtml.match(new RegExp(`^  function ${name}\\([^]*?^  \\}$`, "m")) || [""])[0];
eq(FNS.filter((n) => !cardFn(n)), [], "c257 card: the functions under test were found");
const shown = (full, state = {}) => {
  const st = { result: full, horizon: "ssp245_2050", fam: "ssp", scen: { ssp: "245", rcp: "45" }, view: "impacts", sort: { key: "loss", dir: -1 }, sel: null, ...state };
  const CFG = { bands: full.bands, hazards: full.hazards, horizons: full.horizons, years: full.years, scenarios: full.scenarios, families: full.families };
  return new Function("S", "CFG", "BANDS", "HZ", "MONEY", "DOWNTIME_NOTE", "mixedNote", `${FNS.map(cardFn).join("\n")}\nreturn { summaryHtml, tableHtml, sortedAssets, sizeBasis, esc };`)(
    st, CFG, [null, ...full.bands], full.hazards, full.money_hazards, DOWNTIME_NOTE, mixedNote);
};
const [onMixed, onBare] = [shown(mixed.full), shown(bare.full)];
const summaryText = onMixed.summaryHtml();
eq([times(summaryText, onMixed.esc(NOTE)), summaryText.includes("Average expected damage"), /Expected damage <strong>|Present value|of the value given/.test(summaryText)], [1, true, false], "c257 card summary: the line, and no money");
ok(/Expected damage <strong>/.test(onBare.summaryHtml()) && !onBare.summaryHtml().includes("more than one currency"), "c257 card summary: the bare list's is as before");
const [mixedTable, bareTable] = [onMixed.tableHtml(), onBare.tableHtml()];
eq([times(mixedTable, 'data-sort="loss"'), times(mixedTable, "Annual<br>loss"), times(bareTable, 'data-sort="loss"')], [0, 1, 1], "c257 card table: the Annual loss column stays and does not sort");
eq([times(mixedTable, '<td class="num">–</td>'), times(bareTable, '<td class="num">–</td>')], [1, 0], "c257 card table: a dash for the split asset");
eq([onMixed.sortedAssets().map((a) => a.ref), onBare.sortedAssets().map((a) => a.ref)], [["A", "B"], ["B", "A"]], "c257 card: by loss, a mixed list keeps the file's order");
const size = (full, view) => { const s = shown(full, { view }).sizeBasis(); return [s.label, s.money, s.on]; };
eq([size(mixed.full, "scores"), size(mixed.full, "impacts"), size(bare.full, "scores"), size(bare.full, "impacts")],
  [["value", true, false], ["damage % a year", false, true], ["value", true, true], ["annual loss", true, true]], "c257 card circles: one size in Scores, damage % in Impacts");

// ---------------- 13: a list that is not mixed is as before: the 12 samples, bare and with every figure marked GBP
const { rows: sampleRows, res } = await sample();
const marked = await screen(sampleRows.map((r) => ({ ...r, value: `GBP ${r.value}`, revenue: `GBP ${r.revenue}` })));
const dated = await screen(sampleRows);
ok(!("mixed" in res.full.summary) && res.full.assets.every((a) => !("value_currency" in a) && !("revenue_currency" in a)), "c257 samples: no mixed and no new asset key");
eq(res.full.summary.total_value, 480000000, "c257 samples: the total");
ok(marked.full.assets.every((a) => a.value_currency === "GBP" && a.revenue_currency === "GBP"), "c257 samples in pounds: each asset carries the mark");
const strip = (full) => ({ ...full, assets: full.assets.map(({ value_currency, revenue_currency, ...a }) => a) });
eq(strip(marked.full), dated.full, "c257 samples in pounds: apart from the two keys, the result is the bare list's");
eq([marked.text, marked.compact], [dated.text, dated.compact], "c257 samples in pounds: the short summary and the compact result too");
ok(reportText(marked.full) === reportText(dated.full), "c257 samples in pounds: the text report");
ok(toCsv(marked.full, LINKS.exportFooter) === toCsv(dated.full, LINKS.exportFooter), "c257 samples in pounds: the CSV");
eq(xlsxSheets(marked.full, "").map((s) => s.xml), xlsxSheets(dated.full, "").map((s) => s.xml), "c257 samples in pounds: the workbook");

// a budget with no room for maps: the ZIP built directly from a mixed result has the line once
const made = await buildZip({ result: threeSplit.full, reader: new Reader(fakeEnv()), image: null, reportId: "TESTTESTTESTTEST", info: REPORT, links: LINKS, budget: 128 * 1024 });
const files = unzip(made.bytes);
eq(times(files[Object.keys(files).find((f) => f.endsWith("/README.txt"))].toString("utf8"), noteOf(threeSplit.full)), 1, "c257 ZIP README, built directly: the line once");

// ---------------- 14: /api/screen, the route the upload box uses. The rows are the card's own (its mapper and takeRows), posted
// as screenUpload posts them: rows 1 and 3 of Step 0, row 3 again with a revenue, and row 3 in one currency.
const post = async (assets) => (await handleApi("/api/screen", new Request("https://x/api/screen", { method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ assets }) }), fakeEnv(), "https://x")).json();
const cardRows = (header, rows) => { S.upload = {}; card.takeRows([header, ...rows], "file.csv"); return S.upload.rows; };
const BOTH = [["A", "51.5049", "-0.0195"], ["B", "29.7355", "-95.2700"]];
const WITH_REVENUE = [...HEAD, "Revenue", "LocCurrency"];
for (const [what, header, a, b, marks, currencies] of [
  ["row 1", HEAD, ["£1,000,000"], ["¥100,000,000"], [["£", undefined], ["¥", undefined]], ["£", "¥"]],
  ["row 3", [...HEAD, "LocCurrency"], ["1000000", "GBP"], ["100000000", "JPY"], [["GBP", undefined], ["JPY", undefined]], ["GBP", "JPY"]],
  ["row 3 with a revenue", WITH_REVENUE, ["1000000", "500000", "GBP"], ["100000000", "200000", "JPY"], [["GBP", "GBP"], ["JPY", "JPY"]], ["GBP", "JPY"]],
  ["row 3 in one currency", WITH_REVENUE, ["1000000", "500000", "GBP"], ["100000000", "200000", "GBP"], [["GBP", "GBP"], ["GBP", "GBP"]], null],
]) {
  const { structured, text } = await post(cardRows(header, [[...BOTH[0], ...a], [...BOTH[1], ...b]]));
  eq(structured.assets.map((x) => [x.value, x.value_currency, x.revenue_currency]), [[1000000, ...marks[0]], [100000000, ...marks[1]]], `c257 /api/screen, ${what}: the figures and the asset keys`);
  if (currencies) {
    eq([structured.summary.mixed, structured.summary.total_value, structured.summary.total_revenue], [{ currencies, assets: 0 }, null, null], `c257 /api/screen, ${what}: mixed, with no total`);
    eq(times(text, mixedNote({ currencies, assets: 0 })), 1, `c257 /api/screen, ${what}: the text has the line`);
  } else {
    eq(["mixed" in structured.summary, structured.summary.total_value, structured.summary.total_revenue], [false, 101000000, 700000], `c257 /api/screen, ${what}: the totals`);
  }
}

// ---------------- 15: page 1 of the PDF for a mixed file, with and without the card's map picture and the note on unread figures, as
// c216 has it. The line takes the present value paragraph's place and may leave fewer rows of "Most exposed assets".
const CUT = /^(\d+) of the (\d+) most exposed shown; every asset is in the Assets and scores table$/;
// a JPEG that is only a header (1200 x 600): page 1 is laid out as it is with the card's map
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x02, 0x58, 0x04, 0xb0, 0x01, 0x01, 0x11, 0x00, 0xff, 0xd9]);
const placed = async (result, image) => {
  const doc = await PDFDocument.load(await buildPdf({ result, image, reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: LINKS.pdfFooter }));
  const c = doc.getPages()[0].node.Contents();
  const streams = c instanceof PDFArray ? c.asArray().map((r) => doc.context.lookup(r)) : [c];
  const body = streams.map((s) => Buffer.from(decodePDFRawStream(s).decode()).toString("latin1")).join("\n");
  return [...body.matchAll(/1 0 0 1 (-?[\d.]+) (-?[\d.]+) Tm\s*<([0-9A-Fa-f]+)>\s*Tj/g)].map((m) => ({ y: Number(m[2]), s: Buffer.from(m[3], "hex").toString("latin1") }));
};
const EIGHT = ["GBP", "EUR", "JPY", "CHF", "SEK", "INR", "BRL", "ZAR"];
const MIXES = [
  ["two currencies", (r, i) => ({ ...r, value: `${i % 2 ? "GBP" : "JPY"} ${r.value}` })],
  ["the longest line", (r, i) => ({ ...r, value: `${EIGHT[i % 8]} ${r.value}`, revenue: `USD ${r.revenue}` })],   // eight currencies and every asset split
];
const UNREAD = [["no", null], ["a short", { count: 1, first: "12 mdr kr" }], ["the longest", { count: 500, first: "W".repeat(30) }]];
const rowsShown = [];
for (const [mixName, money] of MIXES) {
  const { full } = await screen(sampleRows.map(money));
  const worst = full.assets.filter((a) => a.overall).sort((a, b) => b.overall.ssp585_2050.score - a.overall.ssp585_2050.score || (b.risk.per.ssp585_2050.ead_pct - a.risk.per.ssp585_2050.ead_pct)).slice(0, 8);
  eq([worst.length, new Set(worst.map((a) => a.name.slice(0, 12))).size, !!full.summary.mixed], [8, 8, true], `c257 PDF rows, ${mixName}: eight assets with different names, in a mixed file`);
  for (const [picture, image] of [["no picture", null], ["a picture", JPEG]]) {
    for (const [noteName, unread] of UNREAD) {
      const what = `${mixName}, ${picture}, ${noteName} unread note`;
      const p1 = await placed(unread ? { ...full, unread } : full, image), text = p1.map((q) => q.s).join(" ");
      const shown = worst.filter((a) => p1.some((q) => q.s.startsWith(a.name.slice(0, 12)))).length;
      const cuts = p1.map((q) => q.s.match(CUT)).filter(Boolean);
      eq(cuts.map((m) => [Number(m[1]), Number(m[2])]), shown < 8 ? [[shown, 8]] : [], `c257 PDF rows, ${what}: the cut line tells the truth`);
      ok(shown > 0, `c257 PDF rows, ${what}: the list has a row`);
      eq(p1.filter((q) => q.y < 30 && !q.s.startsWith("Indicative screening by")).map((q) => q.s), [], `c257 PDF rows, ${what}: nothing below the page's foot`);
      eq(times(text, mixedNote(full.summary.mixed)), 1, `c257 PDF rows, ${what}: the whole line is on page 1`);
      rowsShown.push(`${what}: ${shown} of 8`);
    }
  }
}
// the test runner shows only the end of the output, so the figures for the build notes are printed at exit. The other unit
// files already hold Node's default of ten exit listeners, so room is made for this one and no warning is printed.
process.setMaxListeners(process.getMaxListeners() + 1);
process.on("exit",() => console.log(`c257 for the build notes, rows of "Most exposed assets" in a mixed file: ${rowsShown.join("; ")}`));
