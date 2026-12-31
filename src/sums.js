// Reads a sum of money: the whole text must be one number above zero, with or without thousands separators, currency marks,
// "a year" or scientific notation. Anything else gives null, never a guess: "1.2m", a decimal comma, brackets, a negative sum
// (c214, c216).
// No imports: scripts/build-widget.mjs inlines this file into the card.

// The currency codes are the runtime's own ISO 4217 codes (c216); it holds some withdrawn codes, not all, and lacks some codes
// in use, which SUM_WORDS names. A browser without that list takes any three letters that are not refused.
const SUM_CODES = typeof Intl === "object" && Intl.supportedValuesOf ? Intl.supportedValuesOf("currency").join("|") : "[A-Z]{3}";
// Three letters that are never taken as a currency code (short forms of thousand, million, billion, lakh and crore, units, a
// percentage, and rents by the day, month or quarter), and the currency words, names, marks and codes that are read beside the
// runtime's codes. Both lists are AFC's own.
const SUM_NOT_CODES = "MIO|MLN|MIL|MLD|MRD|MLR|MLJ|MIA|BIO|BIL|BLN|TRN|TSD|THS|TYS|TIS|TON|LAC|LKH|CRS|MDS|PCT|SQM|SQF|PCM|PCW|" +
  "PER|MTH|QTR|DAY|PSF|PSM|TKR|MKR|KKR|MNS|BNS";
const SUM_WORDS = "euros?|pounds?|dollars?|rupees?|francs?|yuan|rand|kron(?:a|or|er)|pesos?|(?:F ?)?CFA|Rs\\.?|kr\\.?|Fr\\.?|RM|R|zł|Kč|Rp|TL|" +
  "Ft|SR|RMB|NIS|NTD|STG|Dhs|KSh|TSh|USh|NKr|DKr|yen|won|lei|leu|lek|GGP|JEP|IMP|SFr|Afs|PRs|NRs|MRs|SRs|Rls|som|sum|hrn|FBu|FRw|" +
  "CLF|COU|MXV|UYI|UYW|VED|BOV|CHE|CHW|USN|CNH";
// Only the letters listed here may stand before "$": any three would read "12 mdr$" as 12.
const SUM_MARK = "(?:\\p{Sc}|(?:US|AU|CA|NZ|HK|NT|MX|SG|CAN|CDN|MEX|BDS|BER|ARG|COL|A|C|S|R) ?\\$|\\$(?:US|AU|CA|NZ|HK)(?!\\p{L})|CN ?¥|GH ?₵|" +
  "(?!" + SUM_NOT_CODES + ")(?:" + SUM_CODES + ")(?!\\p{L})|(?:" + SUM_WORDS + ")(?!\\p{L}))";
const SUM_ABOUT = "(?:(?:~|about|approx\\.?|circa|ca\\.?|c\\.) ?)?";
const SUM_YEAR = "(?: ?(?:p\\.?a\\.?|annually|(?:per |a |/ ?)(?:annum|year|yr)))?";
const SUM_SCI = "\\d+(?:\\.\\d*)?e[+-]?\\d+";
const SUM_GROUPED = "\\d{1,3}(?:,\\d{3})+|\\d{1,2}(?:,\\d{2})+,\\d{3}|\\d{1,3}(?: \\d{3})+|\\d{1,3}(?:'\\d{3})+|\\d{1,3}(?:_\\d{3})+";
// Up to two marks before the sum and two after it, each captured (c257): groups 2, 3, 6 and 7. The sum is group 5.
const SUM_TEXT = new RegExp("^" + SUM_ABOUT + "(\\+?) ?(?:(" + SUM_MARK + ") ?)?(?:(" + SUM_MARK + ") ?)?(\\+?) ?(" + SUM_SCI + "|(?:" + SUM_GROUPED + "|\\d+)(?:\\.\\d*)?|\\.\\d+)" +
  "(?: ?(" + SUM_MARK + "))?(?: ?(" + SUM_MARK + "))?" + SUM_YEAR + "(?: ?approx\\.?)?$", "iu");

const sumText = (v) => String(v == null ? "" : v).replace(/\u2019/g, "'").replace(/\u2212/g, "-").replace(/\s+/g, " ").trim();
// A number above zero stays that number; a negative sum, as a number or as text, is no figure (c216). A text over 60 characters
// is not put to the pattern (the open API takes any text).
function readSum(v) {
  if (typeof v === "number") return isFinite(v) && v > 0 ? v : null;
  const s = sumText(v);
  const m = s.length > 60 ? null : SUM_TEXT.exec(s);
  if (!m || (m[1] && m[4])) return null;
  if ((s.match(/ft/gi) || []).some((ft) => ft !== "Ft")) return null;   // "1200 ft" is a length, not forints
  const n = Number(m[5].replace(/[ ,'_]/g, ""));
  return isFinite(n) && n > 0 ? n : null;
}
// The value and revenue figures that could not be read: a text that holds a digit from 1 to 9, or a negative number.
// { count, first }, or null. "0", "n/a" and "TBC" are not counted.
function unreadSums(rows) {
  const texts = rows.flatMap((r) => [r.value, r.revenue]).filter((v) => (typeof v === "number" ? v < 0 : /[1-9]/.test(String(v == null ? "" : v)) && readSum(v) === null));
  return texts.length ? { count: texts.length, first: String(texts[0]).replace(/[\u0000-\u001f\s]+/g, " ").trim().slice(0, 30) } : null;
}
function unreadNote(u) {
  return (u.count === 1 ? `1 money figure could not be read and is left out: "${u.first}". Write it` : `${u.count} money figures could not be read and are left out. The first is "${u.first}". Write each`) +
    " in full and above zero, like 12000000 or 1,200,000.50, and give revenue for a full year.";
}

// ---- More than one currency (c257). Nothing is converted. Each mark beside a figure, or in a currency column, stands for the
// set of currencies it could mean, and two figures differ for certain only when their sets share none. A mark that is not in
// this table and is not a code on the runtime's list (R, Rls, som, sum, any other sign) says nothing. Which currencies share a
// mark is AFC's table, from ISO 4217, Unicode CLDR's English currency symbols and Wikipedia's list of currency symbols.
// Marks are compared after NFKC, in capitals, without spaces and points.
const SUM_SHARED = [   // [written out as, the marks, the currencies they could mean]
  ["$", "$ DOLLAR DOLLARS", "ARS AUD BBD BMD BND BSD BZD CAD CLP COP CUC CUP DOP FJD GYD HKD JMD KYD LRD MXN NAD NZD SBD SGD SRD TTD TWD USD UYU XCD CVE ZWL BRL MOP NIO TOP WST"],
  ["pesos", "PESO PESOS", "ARS CLP COP CUC CUP DOP MXN PHP UYU"],
  ["£", "£ POUND POUNDS", "EGP FKP GBP GIP LBP SDG SHP SSP SYP"],
  ["¥", "¥", "CNY JPY"],
  ["kr", "KR KRONA KRONOR KRONER", "DKK ISK NOK SEK"],
  ["Rs", "RS RUPEE RUPEES", "INR LKR MUR NPR PKR SCR"],
  ["Fr", "FR FRANC FRANCS", "BIF CDF CHF DJF GNF KMF RWF XAF XOF XPF"],
  ["CFA", "CFA FCFA", "XAF XOF"],
  ["₩", "₩ WON", "KPW KRW"],
  ["lei", "LEI LEU", "MDL RON"],
  ["Dhs", "DHS", "AED MAD"],
  ["₡", "₡", "CRC SVC"],
  ["₼", "₼", "AZN TMT"],
  ["C$", "C$", "CAD NIO"],
  ["SR", "SR SRS", "SAR SCR"],
  ["VED", "VED", "VED VES"],
];
// Marks of one currency: its code, then the marks. The last eight are units of account, each only itself.
const SUM_ONE = "EUR € EURO EUROS|INR ₹|TRY ₺ TL|RUB ₽|ILS ₪ NIS|VND ₫|THB ฿|UAH ₴ HRN|NGN ₦|PHP ₱|PYG ₲|KZT ₸|MNT ₮|LAK ₭|GEL ₾|BDT ৳|GHS ₵ GH₵|" +
  "PLN ZŁ|CZK KČ|HUF FT|MYR RM|BRL R$|SGD S$ SG$|TWD NT$ NTD|HKD HK$ $HK|CHF SFR|IDR RP|KES KSH|TZS TSH|UGX USH|AFN AFS|PKR PRS|NPR NRS|MUR MRS|" +
  "RWF FRW|USD US$ $US USN|AUD A$ AU$ $AU|CAD CA$ $CA CAN$ CDN$|NZD NZ$ $NZ|MXN MX$ MEX$|BBD BDS$|BMD BER$|ARS ARG$|COP COL$|CNY CN¥ YUAN RMB CNH|" +
  "JPY YEN|ZAR RAND|ALL LEK|BIF FBU|NOK NKR|DKK DKR|GBP STG GGP JEP IMP|CLF CLF|COU COU|MXV MXV|UYI UYI|UYW UYW|BOV BOV|CHE CHE|CHW CHW";
const SUM_TABLE = new Map();
for (const [name, marks, codes] of SUM_SHARED) for (const mark of marks.split(" ")) SUM_TABLE.set(mark, { name, codes: codes.split(" ") });
for (const one of SUM_ONE.split("|")) {
  const [code, ...marks] = one.split(" ");
  for (const mark of marks) SUM_TABLE.set(mark, { name: code, codes: [code] });
}
const SUM_ISO = new Set(SUM_CODES.split("|"));   // without the runtime's list this holds no code
function sumMark(text) {
  const key = text.normalize("NFKC").toUpperCase().replace(/[ .]/g, "");
  return SUM_TABLE.get(key) || (SUM_ISO.has(key) ? { name: key, codes: [key] } : null);
}
const sumShare = (a, b) => a.codes.some((c) => b.codes.includes(c));
// "SR$", the Surinamese dollar, is matched as the two marks SR and $, so SR followed by $ is the one mark SRD. Apart from that,
// SR is the Saudi riyal or the Seychelles rupee, and a "$" beside it conflicts.
const SUM_SRD = { name: "SRD", codes: ["SRD"] };
// The marks of one figure or cell, at most two: those that say nothing are dropped; while the sets share a currency, the one with
// the smaller set stands for all; the first that shares none is kept beside it and ends the reading.
function sumReduce(texts) {
  let kept = null;
  for (let i = 0; i < texts.length; i++) {
    const srd = /^sr$/i.test(texts[i]) && texts[i + 1] === "$";
    const mark = srd ? SUM_SRD : texts[i] && sumMark(texts[i]);
    if (srd) i++;
    if (!mark) continue;
    if (!kept) kept = mark;
    else if (!sumShare(kept, mark)) return [kept, mark];
    else if (mark.codes.length < kept.codes.length) kept = mark;
  }
  return kept ? [kept] : [];
}
// A currency cell, or a value_currency sent back: the whole of it, up to 60 characters, is one or two marks, or it says nothing.
const SUM_CELL = new RegExp("^(" + SUM_MARK + ")(?: ?(" + SUM_MARK + "))?$", "iu");
function sumCell(cell) {
  const s = typeof cell === "string" ? sumText(cell) : "";
  const m = s.length > 60 ? null : SUM_CELL.exec(s);
  return m ? sumReduce([m[1], m[2]]) : [];
}
// The currency mark of one figure, as a short text, or null. With no mark in the figure the cell's is used. Where both have one
// and they share a currency, the smaller set; where they share none, the figure's own, which is written beside the number.
function sumCurrency(figure, cell) {
  if (readSum(figure) === null) return null;
  const m = typeof figure === "number" ? null : SUM_TEXT.exec(sumText(figure));
  const own = m ? sumReduce([m[2], m[3], m[6], m[7]]) : [], col = sumCell(cell);
  const narrower = own.length === 1 && col.length === 1 && sumShare(own[0], col[0]) && col[0].codes.length < own[0].codes.length;
  const names = (!own.length || narrower ? col : own).map((mark) => mark.name).join(" ");
  // two marks, SR and $, written in that order would be read back as "SR $", the Surinamese dollar, so they are turned (c267)
  return (names === "SR $" ? "$ SR" : names) || null;
}
// { value_currency, revenue_currency } of a row or an asset, each only where there is a mark. One currency column serves both.
function moneyMarks(raw) {
  const out = {};
  for (const field of ["value", "revenue"]) {
    const mark = sumCurrency(raw[field], raw[`${field}_currency`] ?? raw.currency);
    if (mark) out[`${field}_currency`] = mark;
  }
  return out;
}
const sumAssetMarks = (a) => ["value", "revenue"].flatMap((field) => (a[field] ? sumCell(a[`${field}_currency`]) : []));
// Whether no one currency is in every set.
const sumNoneFits = (marks) => marks.length > 1 && !marks.reduce((left, mark) => left.filter((c) => mark.codes.includes(c)), marks[0].codes).length;
// An asset with a value and a revenue that no single currency fits: its annual loss and present values would add the two.
const splitAsset = (a) => !!(a.value && a.revenue) && sumNoneFits(sumAssetMarks(a));
// Whether one currency fits every value and revenue of the assets given: null when one does, else { currencies, assets }, the
// marks in order of first sight (at most six, then "others") and the number of assets that splitAsset holds for.
function mixedCurrencies(assets) {
  const marks = assets.flatMap(sumAssetMarks);
  if (!sumNoneFits(marks)) return null;
  // a mark several currencies share is not named where one of its currencies is named by itself
  const single = new Set(marks.filter((mark) => mark.codes.length === 1).map((mark) => mark.codes[0]));
  const names = [...new Set(marks.filter((mark) => mark.codes.length === 1 || !mark.codes.some((c) => single.has(c))).map((mark) => mark.name))];
  return { currencies: names.length > 6 ? [...names.slice(0, 6), "others"] : names, assets: assets.filter(splitAsset).length };
}
// The currencies in every one of the marks; none where there is no mark.
const sumCommon = (marks) => (marks.length ? marks.reduce((left, m) => left.filter((c) => m.codes.includes(c)), marks[0].codes) : []);
// Whether the values of a mixed file may be added (c265): every value has a mark and one currency fits them all. This is
// stricter than the rule for mixed, which lets a bare number agree with anything, because a total is here printed in a file
// known to hold several currencies. A value's currencies are first narrowed to those its own revenue can be in, where the two
// can be the same, so that "$" values beside revenues in CAD and USD are not added. AFC's own rule.
const valuesFit = (assets) => {
  let left = null;
  for (const a of assets) if (a.value) {
    const own = sumCell(a.value_currency), both = sumCommon([...own, ...(a.revenue ? sumCell(a.revenue_currency) : [])]);
    const set = own.length && both.length ? both : sumCommon(own);
    left = left ? left.filter((c) => set.includes(c)) : set;
  }
  return !!left && left.length > 0;
};
// The PDF's font cannot draw these three signs, so every output names their currencies in words.
const SUM_UNDRAWN = { "₩": "KPW or KRW", "₡": "CRC or SVC", "₼": "AZN or TMT" };
// The one currency that the marks of all the values leave, as its code, or undefined where they leave several (c314). The values' own
// marks only: valuesFit also narrows "$" by the asset's revenue, which is enough to add the values but not to name their currency.
const sumValuesCode = (assets) => {
  const left = sumCommon(assets.flatMap((a) => (a.value ? sumCell(a.value_currency) : [])));
  return left.length === 1 ? left[0] : undefined;
};
// The line for a mixed file. `valueTotals`: whether the totals that rest on the values alone are given (c265). `assets`: those the
// summary judges (the located ones; in the card's upload box, all the rows), from which their currency is named (c314).
function mixedNote(m, valueTotals, assets = []) {
  const names = m.currencies.map((c) => SUM_UNDRAWN[c] || c);
  const list = `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  const one = m.assets === 1;
  const code = sumValuesCode(assets);
  return `The figures are in more than one currency (${list})` +
    (valueTotals
      ? `. Totals (in ${code ? `${code}, which fits all the values` : "the currency of the values"}) and shares of value and damage can be given. Totals that add the revenues (annual loss, present value in money) cannot, as the revenues do not all fit ${code || "that currency"}. `
      : ", so no money total, value-weighted share or largest event loss is given across the assets. ") +
    (m.assets
      ? `${m.assets} asset${one ? " has" : "s have"} a value and a revenue that no single currency fits, so ${one ? "it has" : "they have"} no annual loss or present value in money. All other money figures of each asset stay`
      : "Each asset's own money figures stay") +
    `, in the currency given for them. For ${valueTotals ? "all totals" : "totals"}, give every figure in one currency.`;
}

export { readSum, unreadSums, unreadNote, sumCurrency, moneyMarks, mixedCurrencies, mixedNote, splitAsset, valuesFit };
