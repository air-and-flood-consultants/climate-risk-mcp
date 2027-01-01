// CSV and Excel (.xlsx) exports of a screening result. The .xlsx is written by hand (SpreadsheetML in a zip)
// so the Worker needs no spreadsheet library.
import { unreadNote, mixedNote } from "./sums.js";
import { DOWNTIME_NOTE } from "./charts.js";
import { noMoneyText } from "./hazards.js";
import { buildLabel } from "./changes.js";

const BAND_LABEL = [null, "Very low", "Low", "Medium", "High", "Very high"];

const MONEY = ["river_flood", "coastal_flood", "tropical_cyclone", "wildfire"];
const rd = (v, n) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10 ** n) / 10 ** n);
const famLabel = (r, h) => (h.family ? r.families[h.family] : "Baseline");
const scenLabel = (r, h) => (h.family ? r.scenarios[h.family][h.scenario].label : "Today");
const pvOf = (a, h) => (h.family ? a.risk?.pv?.[`${h.family}${h.scenario}`] : null);
// The 1-in-200 event damage as every place prints it (c085): two significant figures, then at most 3 decimals, and never below
// the 1-in-100 figure beside it as that place prints it (p100, already in that place's rounding). Where rounding would take it
// below, the 1-in-100's printed value stands (held), which can then show more than two figures. text.js uses it too.
export function event200(v200, p100) {
  if (v200 == null) return { value: null, held: false };
  const value = rd(Number(v200.toPrecision(2)), 3), held = p100 != null && value != null && value < p100;
  return { value: held ? p100 : value, held };
}
// "Located from" for a point that was refused (refused_point), in the CSV and the "Not located" sheet.
const refusedFrom = (p) => (p.precision == null ? "coordinates (not usable)" : `${p.precision} (refused)`);

// One row per asset and view (today, then each family, scenario and horizon).
function rowsFor(r) {
  const H = r.horizons, Z = r.hazards;
  const head = ["Ref", "Asset", "Type given", "Treated as", "Country", "Latitude", "Longitude", "Located from", "Value", "Annual revenue",
    "View", "Family", "Scenario", "Year", "Overall score", "Overall", ...Z.map((z) => `${z.short} score`),
    "Expected annual damage % of value", ...MONEY.map((id) => `${Z.find((z) => z.id === id).short} damage %`),
    "Damage % in a 1-in-100 event after flood protection (worst of flood and cyclone)",
    "Downtime days a year", "Working days lost to heat", "Operations lost %", "Expected annual damage (value)", "Disruption (revenue)", "Annual loss",
    "PV of losses to 2050", "PV of losses to 2100", "Of which climate change, PV to 2050", "Of which climate change, PV to 2100",
    "Undiscounted losses to 2050", "Undiscounted losses to 2100",
    "Damage % in a 1-in-200 event after flood protection, to two significant figures (worst of flood and cyclone; one event at this asset; 0 can mean a dry flood map, or defences to 1 in 200 years or more)",
    "Notes"];
  const rows = [];
  for (const a of r.assets) {
    const at = a.location || a.refused_point, from = a.location ? a.location.precision : a.refused_point && refusedFrom(a.refused_point);
    const base = [a.ref, a.name, a.type, a.class?.label ?? null, a.country, at?.latitude, at?.longitude, from, a.value, a.revenue];
    if (!a.overall) { rows.push([...base, ...Array(head.length - base.length - 1).fill(null), a.problem]); continue; }
    for (const h of H) {
      const k = a.risk.per[h.id], o = a.overall[h.id], pv = pvOf(a, h);
      const notes = [...new Set(Z.flatMap((z) => a.scores[z.id][h.id]?.notes || []))].join("; ");
      rows.push([...base, h.label, famLabel(r, h), scenLabel(r, h), h.year || "Today", o.score, BAND_LABEL[o.score],
        ...Z.map((z) => a.scores[z.id][h.id]?.score ?? null),
        rd(k.ead_pct, 4), ...MONEY.map((id) => rd(k.by[id]?.ead_pct ?? 0, 4)), rd(k.tail_100_pct, 3),
        rd(k.downtime_days, 2), rd(k.heat_lost_days, 2), rd(k.ops_loss_pct, 3), rd(k.eal, 0), rd(k.disruption, 0), rd(k.annual_loss, 0),
        pv ? rd(pv.value_2050, 0) : null, pv ? rd(pv.value_2100, 0) : null, pv ? rd(pv.climate_value_2050, 0) : null, pv ? rd(pv.climate_value_2100, 0) : null,
        pv ? rd(pv.undiscounted_value_2050, 0) : null, pv ? rd(pv.undiscounted_value_2100, 0) : null,
        event200(k.tail_200_pct, rd(k.tail_100_pct, 3)).value, notes || null]);
    }
  }
  return { head, rows };
}

export const csvCell = (v) => {
  if (v == null) return "";
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s) && typeof v === "string") s = `'${s}`; // no formula injection in spreadsheet apps
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

// The two texts the CSV, the workbook and the portfolio PDF (report.js) share (c036), each written once: what the damage and
// disruption figures are, and why a score and a damage figure can disagree.
export const BASIS_NOTE = "Damage and disruption are expected annual figures from generic published curves (wildfire: an assumed loss rate), before insurance and any site measures; flood losses allow for any regional protection standard. Money is in the currency of the values given. Indicative screening, not a site-specific assessment or loss estimate.";
export const SCORE_NOTE = "A score rates the hazard at the point. Damage is worked out separately: for floods, from curves for the asset's type and continent, after the protection standard; for cyclones, from modelled winds and a regional curve, where the score counts past storms. Only flooding, cyclones and wildfire have a damage figure, so a High score for heat or drought adds no damage. A High score can therefore sit beside a small damage figure, and the reverse.";

// The sentences the CSV closes with (before its link); the ZIP's README (zipexport.js) says the same.
export const csvClosing = (r) => `Indicative physical climate risk screening by Air & Flood Consultants, ${r.checked_on}, ${buildLabel(r)}. Scores 1 Very low to 5 Very high. The overall score is the highest hazard score, leaving out temperature rise (Warming) and sea level rise (Sea level), which are shown but not counted. ${DOWNTIME_NOTE} ${BASIS_NOTE} ${SCORE_NOTE}`;

export function toCsv(r, footer) {
  const { head, rows } = rowsFor(r);
  const lines = [head, ...rows].map((row) => row.map(csvCell).join(","));
  // The money figures not read, when there are some (c216), and more than one currency (c257), in the answer's words, each in a
  // row of its own.
  lines.push("", ...(r.unread ? [csvCell(unreadNote(r.unread))] : []), ...(r.summary?.mixed ? [csvCell(mixedNote(r.summary.mixed, r.summary.total_value != null, r.assets.filter((a) => a.location)))] : []),
    csvCell(`${csvClosing(r)} ${footer || ""}`));
  lines.push(csvCell(`Sources: ${r.attribution}`));
  return "﻿" + lines.join("\r\n") + "\r\n";
}

// ---------------------------------------------------------------- xlsx
const xml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
const colName = (i) => { let s = ""; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };

// style ids: 0 default, 1 header, 2-6 bands 1-5, 7 wrap, 8 title, 9 bold, 10 muted small, 11 number 0dp, 12 0.000, 13 0.0
function cell(ref, v, style) {
  const s = style ? ` s="${style}"` : "";
  if (v == null || v === "") return style ? `<c r="${ref}"${s}/>` : "";
  if (typeof v === "number" && Number.isFinite(v)) return `<c r="${ref}"${s}><v>${v}</v></c>`;
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
}

// A paragraph (c036): one text in column A, merged over the first `cols` columns. A spreadsheet does not fit a row to a merged
// cell, so the row's height is set here: 13 points a line and 3 spare, at most the 409 points Excel allows. `width` is the sum
// of the merged columns' widths (digits of the default font), taken as the characters in a line.
const para = (text, cols, width) => Object.assign([[text, 7]], { cols,
  ht: Math.min(409, 13 * String(text).split("\n").reduce((n, line) => n + Math.ceil(line.length / width), 0) + 3) });
// The merged ranges and row heights of a sheet's paragraphs, from where each one falls.
const layout = (rows) => ({
  merge: rows.flatMap((row, i) => (row.cols ? [`A${i + 1}:${colName(row.cols - 1)}${i + 1}`] : [])),
  heights: Object.fromEntries(rows.flatMap((row, i) => (row.ht ? [[i + 1, row.ht]] : []))),
});

function sheet(rows, { widths = [], freeze = null, merge = [], heights = {} } = {}) {
  const cols = widths.length ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>` : "";
  const pane = freeze ? `<sheetViews><sheetView workbookViewId="0"><pane xSplit="${freeze[0]}" ySplit="${freeze[1]}" topLeftCell="${colName(freeze[0])}${freeze[1] + 1}" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>`
    : `<sheetViews><sheetView workbookViewId="0"/></sheetViews>`;
  const body = rows.map((row, ri) => `<row r="${ri + 1}"${heights[ri + 1] ? ` ht="${heights[ri + 1]}" customHeight="1"` : ""}>${row.map((c, ci) => {
    const [v, st] = Array.isArray(c) ? c : [c, 0];
    return cell(`${colName(ci)}${ri + 1}`, v, st);
  }).join("")}</row>`).join("");
  const mg = merge.length ? `<mergeCells count="${merge.length}">${merge.map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>` : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${pane}<sheetFormatPr defaultRowHeight="15"/>${cols}<sheetData>${body}</sheetData>${mg}</worksheet>`;
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="3"><numFmt numFmtId="164" formatCode="#,##0"/><numFmt numFmtId="165" formatCode="0.000"/><numFmt numFmtId="166" formatCode="0.0"/></numFmts>
<fonts count="5"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Arial"/></font><font><b/><sz val="14"/><color rgb="FF2B6585"/><name val="Arial"/></font><font><b/><sz val="10"/><name val="Arial"/></font><font><sz val="9"/><color rgb="FF5F5F5F"/><name val="Arial"/></font></fonts>
<fills count="8"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF357CA2"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF1A9850"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF91CF60"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFFEE08B"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFFC8D59"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFD73027"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="14">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>
<xf numFmtId="0" fontId="1" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="4" borderId="0" xfId="0" applyFill="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="5" borderId="0" xfId="0" applyFill="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="6" borderId="0" xfId="0" applyFill="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="0" fontId="1" fillId="7" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
</cellXfs></styleSheet>`;

const bandCell = (s) => (s ? [s, 1 + s] : [null, 0]);

export function xlsxSheets(r, footerUrl) {
  const H = r.horizons, Z = r.hazards;
  const S = r.summary;
  const n0 = (v) => (v == null ? null : [Math.round(v), 11]);
  const n3 = (v) => (v == null ? null : [rd(v, 4), 12]);
  const n1 = (v) => (v == null ? null : [rd(v, 2), 13]);
  // the 1-in-200 cell beside a 1-in-100 cell n3(v100): that cell's own value and style where the print rule holds it (c085)
  const n200 = (v200, v100) => { const x = event200(v200, v100 == null ? null : rd(v100, 4)); return x.held ? [x.value, 12] : x.value; };
  const tl = S.by_horizon.today.tail_largest;   // null when no asset has a value and a 1-in-100 event damage
  // The two sheets with paragraphs: their column widths, and a paragraph over A to H of Summary or A to F of Method.
  const sumWidths = [30, 10, 10, 10, 10, 10, 12, 16, 18, 18, 14, 18, 18, 18];
  const methodWidths = [22, 12, 40, 22, 22, 22, 22, 22, 50, 50];
  const span = (widths, cols) => widths.slice(0, cols).reduce((t, w) => t + w, 0);
  const sumPara = (t) => para(t, 8, span(sumWidths, 8));
  const methodPara = (t) => para(t, 6, span(methodWidths, 6));
  const scenarios = r.method.scenarios.replace("the card flags these", "the Notes columns flag these");
  // The value of the assets rated High or above (c036): the numerator of the share beside it. An asset with no value given is
  // in neither, so where only some have one the subtitle says how many.
  const located = r.assets.filter((a) => a.location);
  const valued = located.filter((a) => a.value).length;
  const partly = valued > 0 && valued < located.length ? ` (${valued} of ${located.length} located assets have a value)` : "";
  const highValue = (h) => located.reduce((t, a) => t + (a.overall[h.id].score >= 4 && a.value ? a.value : 0), 0);
  // In a mixed file (c257) every total that adds a revenue says "n/a", and so does every total and share that rests on the
  // values alone where no one currency fits them (c265).
  const total = (v) => (S.mixed ? "n/a" : v);
  const ofValue = (v) => (S.mixed && S.total_value == null ? "n/a" : v);
  // 1. Summary
  const sum = [
    [["Physical climate risk screening", 8]],
    [[`Air & Flood Consultants · ${r.checked_on} · ${S.assets} assets, ${S.located} located` + (S.total_value ? ` · total value ${Math.round(S.total_value).toLocaleString("en-GB")}${partly}` : "") + ` · ${buildLabel(r)}`, 10]],
    sumPara(BASIS_NOTE),
    ...(S.mixed ? [sumPara(mixedNote(S.mixed, S.total_value != null, located))] : []),
    ...(r.unread ? [sumPara(unreadNote(r.unread))] : []),
    [],
    [["Portfolio by view", 9]],
    [["View", 1], ...[5, 4, 3, 2, 1].map((b) => [BAND_LABEL[b], 1 + b]), ["High or Very high", 1], ["Share of value High or above", 1],
      ["Value of the assets rated High or above (value exposed, not a loss)", 1],
      ["Expected annual damage (value)", 1], ["Damage % of value", 1], ["Downtime days a year (all assets)", 1], ["Working days lost to heat (all assets)", 1], ["Annual loss incl. disruption", 1]],
    ...H.map((h) => {
      const c = S.by_horizon[h.id];
      return [h.label, ...[5, 4, 3, 2, 1].map((b) => c.counts[b]), c.high_or_above, ofValue(c.high_value_share == null ? "n/a (no values)" : `${c.high_value_share}%`),
        ofValue(S.total_value ? n0(highValue(h)) : "n/a (no values)"),
        ofValue(n0(c.eal)), ofValue(n3(c.ead_pct_of_value)), n1(c.downtime_days), n1(c.heat_lost_days), total(n0(c.annual_loss))];
    }),
    [],
    [[`Present value of expected losses from ${r.var.startYear}, discounted at the ${r.var.discountText}`, 9]],
    [["Scenario", 1], ["Family", 1], ["To 2050 (value)", 1], ["To 2100 (value)", 1], ["Damage to 2050, % of value", 1], ["Damage to 2100, % of value", 1],
      ["Of which climate change, to 2050 (value)", 1], ["Of which climate change, to 2100 (value)", 1], ["Undiscounted to 2050 (value)", 1], ["Undiscounted to 2100 (value)", 1]],
    ...Object.entries(r.scenarios).flatMap(([f, sc]) => Object.entries(sc).map(([k, x]) => {
      const pv = S.pv[`${f}${k}`];
      return [x.label, r.families[f], total(n0(pv.value_2050)), total(n0(pv.value_2100)), ofValue(n3(pv.pct_2050)), ofValue(n3(pv.pct_2100)),
        ...[n0(pv.climate_value_2050), n0(pv.climate_value_2100), n0(pv.undiscounted_value_2050), n0(pv.undiscounted_value_2100)].map(total)];
    })),
    ...(tl ? [[[`Largest 1-in-100 event damage today: ${tl.name}, ${Math.round(tl.loss).toLocaleString("en-GB")} (${rd(tl.pct, 1)}% of value, ${Z.find((z) => z.id === tl.hazard)?.label ?? tl.hazard}). Event damages are not added across assets.`, 0]]] : []),
    [],
    [["How to read this", 9]],
    sumPara(r.method.scale), sumPara(SCORE_NOTE), sumPara(scenarios), sumPara(r.method.impacts), sumPara(r.method.var),
    ...r.method.limits.map(sumPara),
    [],
    [[`Need a site-specific assessment? ${footerUrl}`, 10]],
  ];
  // 2. Scores: asset x view, hazard scores coloured
  const scores = [["Ref", "Asset", "Country", "View", "Overall", ...Z.map((z) => z.short), "Notes"].map((t) => [t, 1])];
  for (const a of r.assets) {
    if (!a.overall) { scores.push([a.ref, a.name, a.country, null, null, ...Z.map(() => null), a.problem]); continue; }
    for (const h of H) {
      const notes = [...new Set(Z.flatMap((z) => a.scores[z.id][h.id]?.notes || []))].join("; ");
      scores.push([a.ref, a.name, a.country, h.label, bandCell(a.overall[h.id].score), ...Z.map((z) => bandCell(a.scores[z.id][h.id]?.score)), notes || null]);
    }
  }
  // 3. Impacts: asset x view x hazard. The 1-in-100 wind is the 1-minute wind, as the card and the hazard PDFs give it: STORM's
  // 10-minute w100 divided by 0.88 (Bloemendaal et al. 2020b). Drought's days_affected is its longest dry spell, not days a year,
  // so it has a column of its own (c036). A reader by position keeps columns A to M. The 1-in-200 damage is last before Notes (c085).
  const imp = [["Asset", "View", "Hazard", "Score", "What it means", "Expected annual damage %", "Damage % without defences", "Downtime days a year (floods: to full restoration)", "Days affected a year",
    "Working days lost to heat", "1-in-100 flood depth (m)", "Damage % in a 1-in-100 event after flood protection", "Protection (1 in N years)",
    "1-in-100 wind, 1-minute (m/s)", "Longest dry spell (days)", "Damage % in a 1-in-200 event at this asset, after flood protection, to two significant figures", "Notes"].map((t) => [t, 1])];
  for (const a of r.assets) {
    if (!a.scores) continue;
    for (const h of H) for (const z of Z) {
      const s = a.scores[z.id][h.id];
      if (!s) continue;
      const m = s.impact || {};
      const depth = z.id === "river_flood" || z.id === "coastal_flood" ? m.d100 : null;
      const wind = z.id === "tropical_cyclone" && m.w100 ? Math.round(m.w100 / 0.88) : null;
      const affected = m.days_affected != null ? n1(m.days_affected) : null;
      imp.push([a.name, h.label, z.label, bandCell(s.score), [s.text + (s.note ? `. ${s.note}` : ""), 7],
        m.ead != null ? n3(m.ead * 100) : null, m.ead_unprotected != null && m.ead_unprotected !== m.ead ? n3(m.ead_unprotected * 100) : null,
        m.downtime_days != null ? n1(m.downtime_days) : null, z.id === "drought" ? null : affected,
        m.lost_days != null ? n1(m.lost_days) : null, depth ?? null, n3(a.risk?.per[h.id]?.by[z.id]?.dr100_pct), (z.id === "river_flood" ? a.region?.river_protection : z.id === "coastal_flood" ? a.region?.coastal_protection : null) || null,
        wind, z.id === "drought" ? affected : null, n200(a.risk?.per[h.id]?.by[z.id]?.dr200_pct, a.risk?.per[h.id]?.by[z.id]?.dr100_pct), (s.notes || []).join("; ") || null]);
    }
  }
  // 4. Value at risk: one row per asset
  const scen = Object.entries(r.scenarios).flatMap(([f, sc]) => Object.entries(sc).map(([k, x]) => ({ key: `${f}${k}`, label: x.label })));
  const varHead = ["Ref", "Asset", "Treated as", "Value", "Annual revenue", "Damage % today", "Annual loss today", "1-in-100 event damage % today (after flood protection)", "1-in-100 event loss today (after flood protection)",
    ...scen.flatMap((x) => [`Damage % 2050 ${x.label}`, `Annual loss 2050 ${x.label}`, `PV to 2050 ${x.label}`, `PV to 2100 ${x.label}`,
      `1-in-100 event damage % 2050 ${x.label} (after flood protection)`, `Of which climate change, PV to 2050 ${x.label}`, `Of which climate change, PV to 2100 ${x.label}`]),
    "1-in-200 event damage % today, to two significant figures (one event at this asset, after flood protection; 0 can mean a dry flood map, or defences to 1 in 200 years or more)"];
  const vr = [varHead.map((t) => [t, 1])];
  for (const a of r.assets) {
    if (!a.risk) continue;
    const row = [a.ref, a.name, a.class.label, n0(a.value), n0(a.revenue), n3(a.risk.per.today.ead_pct), n0(a.risk.per.today.annual_loss),
      n3(a.risk.per.today.tail_100_pct), n0(a.risk.per.today.tail_100_loss)];
    for (const x of scen) {
      const k = `${x.key}_2050`;
      row.push(n3(a.risk.per[k].ead_pct), n0(a.risk.per[k].annual_loss), n0(a.risk.pv[x.key].value_2050), n0(a.risk.pv[x.key].value_2100),
        n3(a.risk.per[k].tail_100_pct), n0(a.risk.pv[x.key].climate_value_2050), n0(a.risk.pv[x.key].climate_value_2100));
    }
    row.push(n200(a.risk.per.today.tail_200_pct, a.risk.per.today.tail_100_pct));
    vr.push(row);
  }
  // 5. Method
  const meth = [[["Method and sources", 8]], [], [["Scale", 9]], methodPara(r.method.scale), methodPara(SCORE_NOTE), [["Scenarios and horizons", 9]], methodPara(scenarios),
    [["Impacts", 9]], methodPara(BASIS_NOTE), methodPara(r.method.impacts), [["Value at risk", 9]], methodPara(r.method.var), [],
    [["Hazard", 1], ["Type", 1], ["What is measured", 1], ["1 Very low", 2], ["2 Low", 3], ["3 Medium", 4], ["4 High", 5], ["5 Very high", 6], ["Impact", 1], ["Source", 1]],
    ...Z.map((z) => [z.label, z.type, [z.measure, 7], ...z.bands.map((b) => [b, 7]), [noMoneyText(z), 7], [z.source, 7]]),
    [], [["Asset types", 9]], [["Treated as", 1], ["Hazus class", 1], ["JRC damage curve", 1], ["Output recaptured after downtime", 1]],
    ...r.classes.map((c) => [c.label, c.hazus, c.occ === "res" ? "Residential" : c.occ === "com" ? "Commercial" : "Industrial", `${Math.round(c.recapture * 100)}%`]),
    methodPara("Data centres take no recapture (0%). This is AFC's judgement, decided on 5 December 2026, not a Hazus figure: Hazus gives its IND5 class 98%, but a data centre's lost hours of service are not made up later."),
    [], [["Data and licences", 9]], methodPara(r.attribution), [], [["Limitations", 9]], ...r.method.limits.map(methodPara)];
  const sheets = [
    { name: "Summary", xml: sheet(sum, { widths: sumWidths, ...layout(sum) }) },
    { name: "Scores", xml: sheet(scores, { widths: [10, 30, 16, 22, 9, ...Z.map(() => 11), 60], freeze: [2, 1] }) },
    { name: "Impacts", xml: sheet(imp, { widths: [28, 22, 18, 8, 60, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 50], freeze: [1, 1] }) },
    { name: "Value at risk", xml: sheet(vr, { widths: [10, 30, 22, 14, 14, 12, 14, 12, 14, ...scen.flatMap(() => [12, 14, 14, 14, 12, 14, 14]), 14], freeze: [2, 1] }) },
    { name: "Method", xml: sheet(meth, { widths: methodWidths, ...layout(meth) }) },
  ];
  const missing = r.assets.filter((a) => a.problem);
  if (missing.length) sheets.push({ name: "Not located", xml: sheet([["Asset", "Address given", "Problem", "Latitude read", "Longitude read", "Read from"].map((t) => [t, 1]),
    ...missing.map((a) => { const p = a.refused_point; return [a.name, a.address, [a.problem, 7], p?.latitude, p?.longitude, p && refusedFrom(p)]; })], { widths: [30, 40, 70, 14, 14, 24] }) });
  return sheets;
}

// ---- zip (stored, or deflated where CompressionStream supports deflate-raw)
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
async function deflate(b) {
  if (typeof CompressionStream === "undefined") return null;
  try {
    const s = new Blob([b]).stream().pipeThrough(new CompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(s).arrayBuffer());
  } catch { return null; }
}

// The MS-DOS date of "YYYY-MM-DD": day in bits 0 to 4, month in bits 5 to 8, years since 1980 in bits 9 to 15 (time 0). A date
// that is not a real one from 1980 to 2107 gives the default, 0x5b21 (the date every entry of the .xlsx has always had).
const DOS_DATE_DEFAULT = 0x5b21;
function dosDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ""));
  if (!m) return DOS_DATE_DEFAULT;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  return y >= 1980 && y <= 2107 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? (y - 1980) * 512 + mo * 32 + d : DOS_DATE_DEFAULT;
}

// `files`: [{ name, data (a string or bytes), store? }]. An entry with `store: true` is written as it is (method 0), never passed to
// deflate: PNG, PDF and .xlsx are already compressed. `date` ("YYYY-MM-DD") sets the date of every entry; without it, 0x5b21.
export async function zip(files, { date } = {}) {
  const enc = new TextEncoder();
  const parts = [], central = [];
  const dos = date ? dosDate(date) : DOS_DATE_DEFAULT;
  let off = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const data = typeof f.data === "string" ? enc.encode(f.data) : f.data;
    const crc = crc32(data);
    const def = f.store ? null : await deflate(data);
    const useDef = def && def.length < data.length;
    const body = useDef ? def : data;
    const method = useDef ? 8 : 0;
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, method, true);
    lh.setUint16(10, 0, true); lh.setUint16(12, dos, true); lh.setUint32(14, crc, true); lh.setUint32(18, body.length, true);
    lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
    parts.push(new Uint8Array(lh.buffer), name, body);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
    ch.setUint16(10, method, true); ch.setUint16(12, 0, true); ch.setUint16(14, dos, true); ch.setUint32(16, crc, true);
    ch.setUint32(20, body.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, name.length, true);
    ch.setUint32(42, off, true);
    central.push(new Uint8Array(ch.buffer), name);
    off += 30 + name.length + body.length;
  }
  const cdSize = central.reduce((s, p) => s + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, off, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
  let p = 0;
  for (const a of all) { out.set(a, p); p += a.length; }
  return out;
}

export async function toXlsx(r, footerUrl) {
  const sheets = xlsxSheets(r, footerUrl);
  const wb = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${xml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`;
  const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
  const types = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`;
  const core = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>Physical climate risk screening</dc:title><dc:creator>Air &amp; Flood Consultants</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${r.checked_on}T00:00:00Z</dcterms:created></cp:coreProperties>`;
  return zip([
    { name: "[Content_Types].xml", data: types },
    { name: "_rels/.rels", data: rels },
    { name: "docProps/core.xml", data: core },
    { name: "xl/workbook.xml", data: wb },
    { name: "xl/_rels/workbook.xml.rels", data: wbRels },
    { name: "xl/styles.xml", data: STYLES },
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: s.xml })),
  ]);
}
