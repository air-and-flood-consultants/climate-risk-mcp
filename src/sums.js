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
const SUM_TEXT = new RegExp("^" + SUM_ABOUT + "(\\+?) ?(?:" + SUM_MARK + " ?){0,2}(\\+?) ?(" + SUM_SCI + "|(?:" + SUM_GROUPED + "|\\d+)(?:\\.\\d*)?|\\.\\d+)" +
  "(?: ?" + SUM_MARK + "){0,2}" + SUM_YEAR + "(?: ?approx\\.?)?$", "iu");

// A number above zero stays that number; a negative sum, as a number or as text, is no figure (c216). A text over 60 characters
// is not put to the pattern (the open API takes any text).
function readSum(v) {
  if (typeof v === "number") return isFinite(v) && v > 0 ? v : null;
  const s = String(v == null ? "" : v).replace(/\u2019/g, "'").replace(/\u2212/g, "-").replace(/\s+/g, " ").trim();
  const m = s.length > 60 ? null : SUM_TEXT.exec(s);
  if (!m || (m[1] && m[2])) return null;
  if ((s.match(/ft/gi) || []).some((ft) => ft !== "Ft")) return null;   // "1200 ft" is a length, not forints
  const n = Number(m[3].replace(/[ ,'_]/g, ""));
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

export { readSum, unreadSums, unreadNote };
