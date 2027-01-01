// The screening as a Markdown report, for MCP clients that read text and show no result card
// (Claude Code, Codex, Cursor, VS Code, Claude Desktop without MCP Apps, scripts). ChatGPT gets the short
// summary in screen.js instead, because its card shows the detail.
// Everything here is formatting: the scores and impacts come from screen.js, unchanged.
import { BANDS, KEY_HORIZONS, SCENARIOS, VAR, MCP_LINKS, REPO, LIMITS } from "./config.js";
import { HAZARDS } from "./hazards.js";
import { centreNote, streetNote, problemText } from "./geocode.js";
import { BASIS_NOTE, SCORE_NOTE, event200 } from "./exports.js";
import { portfolioFlags, PORTFOLIO_FLAG_COUNTS } from "./report.js";
import { unreadNote, mixedNote } from "./sums.js";
import { DOWNTIME_NOTE } from "./charts.js";
import { jumpLine } from "./river.js";
import { orderLine } from "./screen.js";
import { buildLabel } from "./changes.js";

const NONE_LOCATED = "No asset was located, so this report has no scores or figures; the reason for each is under Not located.";   // c174
const band = (s) => (s ? `${s} ${BANDS[s].label}` : "n/a");
const num = (v, dp = 0) => (v == null || !Number.isFinite(v) ? "n/a" : v.toLocaleString("en-GB", { minimumFractionDigits: dp, maximumFractionDigits: dp }));
const pct = (v, dp = 2) => (v == null || !Number.isFinite(v) ? "n/a" : `${v.toFixed(dp)}%`);
// The 1-in-200 event damage cell beside the 1-in-100's 1 decimal (c085): the 1-in-100's own text where the print rule holds it.
const pct200 = (v200, v100) => {
  const x = event200(v200, v100 == null ? null : Number(v100.toFixed(1)));
  return x.value == null ? "n/a" : x.held ? pct(v100, 1) : `${x.value}%`;
};
const EVENT_ZEROS = "A 0 in the event damage columns can mean that the flood map is dry at the asset, or that the flood protection standard is that return period or higher. It does not mean the asset cannot flood.";
const cell = (s) => String(s ?? "").replace(/\|/g, "/").replace(/\s+/g, " ").trim();
const row = (cells) => `| ${cells.map(cell).join(" | ")} |`;
const table = (head, rows) => [row(head), row(head.map(() => "---")), ...rows.map(row)].join("\n");

const SHORT_SOURCES =
  "WRI Aqueduct Floods v2 (CC BY 4.0), FLOPROS (CC BY 3.0), World Bank CCKP CMIP6 (CC BY 4.0), IPCC AR6 Interactive Atlas CMIP5 " +
  "(CC BY 4.0), NOAA IBTrACS, STORM (CC0), GFED5 (CC BY 4.0), Quilcaille et al. 2023 fire weather (CC BY 4.0), GPW v4 (CC BY 4.0), " +
  "IPCC AR6 sea level projections (Fox-Kemper et al. 2021, Garner et al. 2021, Kopp et al. 2023; CC BY 4.0), " +
  "JRC depth-damage functions (CC BY 4.0), FEMA Hazus, Emanuel 2011 and Eberenz et al. 2021, Foster et al. 2021; addresses © OpenStreetMap contributors (ODbL)";

// The views a flag applies to, grouped so that nothing is lost and 19 views stay short: scenarios with the same years share
// one bracket, for example "SSP1-2.6 (2100); RCP2.6 (2050, 2100)". A view with no scenario (Today) comes first by its label.
function viewGroups(views) {
  const groups = new Map();   // years -> scenario labels, in the order each set of years is first met
  for (const [f, scenarios] of Object.entries(SCENARIOS)) for (const [k, sc] of Object.entries(scenarios)) {
    const years = views.filter((h) => h.family === f && h.scenario === k).map((h) => h.year).sort().join(", ");
    if (!years) continue;
    if (!groups.has(years)) groups.set(years, []);
    groups.get(years).push(sc.label);
  }
  return [...views.filter((h) => !h.scenario).map((h) => h.label), ...[...groups].map(([years, labels]) => `${labels.join(", ")} (${years})`)].join("; ");
}

// full: buildResult(...).full. files: [{ label, where }] (download links or saved file paths), or null.
// note: a sentence about the files (for example why there are none).
export function reportText(full, { files = null, filesNote = "" } = {}) {
  const s = full.summary;
  const H = Object.fromEntries(full.horizons.map((h) => [h.id, h]));
  const located = full.assets.filter((a) => a.overall);
  const hasMoney = full.assets.some((a) => a.value || a.revenue);
  // data borrowed from another scenario or year: c036's rule and c018's texts, over all 19 views
  const flags = portfolioFlags(full, full.horizons), starred = new Set(flags.list.flatMap((f) => f.views));
  const out = [];

  out.push(`Screened ${s.assets} asset${s.assets === 1 ? "" : "s"} for physical climate risk (${s.located} located). Checked ${full.checked_on}, ${buildLabel(full)}.`);
  out.push("Each hazard is scored 1 Very low, 2 Low, 3 Medium, 4 High or 5 Very high from open scientific datasets; an asset's overall score is its worst hazard, leaving out temperature rise and sea level rise (shown as indicators). " +
    BASIS_NOTE);
  out.push(located.length ? DOWNTIME_NOTE : NONE_LOCATED);   // once, above both tables that print downtime days (c186)

  // ---- portfolio, every view
  if (located.length) out.push("\n## Portfolio by scenario and horizon");
  // Above the table, never straight under it (a Markdown table would take the line as a row), with an empty line between.
  const above = [];
  if (starred.size) above.push("Views marked * use data borrowed from another scenario or year, here and in the rest of this report: see Flags.");
  const valued = located.filter((a) => a.value).length;
  // In a mixed file (c257) there is no annual loss or present value across assets, so a sentence about each asset's own annual
  // loss stands in the place of each of the two. Where the value totals are given (c265), the first also says whom they cover.
  if (valued && valued < located.length) {
    const covered = "in the table below, value at High or above, expected annual damage and damage % of value cover those only. ";
    above.push(`${valued} of ${located.length} located assets have a value: ` + (!s.mixed
      ? `${covered}All other money figures here, such as annual loss and present values, leave out damage to the rest.`
      : s.total_value == null ? "for the others, any annual loss is disruption only and includes no damage."
        : `${covered}For the others, any annual loss is disruption only and includes no damage.`));
  } else if (!valued && located.some((a) => a.revenue)) {
    above.push(s.mixed ? "No located asset has a value: any annual loss here is disruption only and includes no damage."
      : "No located asset has a value: the money figures here, such as annual loss and present values, are disruption only and include no damage.");
  }
  if (s.mixed) above.push(mixedNote(s.mixed, s.total_value != null, full.assets.filter((a) => a.location)));
  if (full.unread) above.push(unreadNote(full.unread));
  if (above.length) out.push(`${above.join("\n")}\n`);
  const pHead = ["View", "Very high", "High", "Medium", "Low", "Very low"];
  if (s.total_value) pHead.push("Value at High or above", "Expected annual damage", "Damage % of value");
  if (hasMoney && !s.mixed) pHead.push("Annual loss incl. disruption");
  pHead.push("Downtime days (sum)", "Working days lost to heat (sum)");
  if (located.length) out.push(table(pHead, full.horizons.map((h) => {
    const b = s.by_horizon[h.id];
    const r = [starred.has(h) ? `${h.label} *` : h.label, ...[5, 4, 3, 2, 1].map((k) => b.counts[k])];
    if (s.total_value) r.push(b.high_value_share == null ? "n/a" : `${b.high_value_share}%`, num(b.eal), pct(b.ead_pct_of_value, 3));
    if (hasMoney && !s.mixed) r.push(num(b.annual_loss));
    r.push(num(b.downtime_days, 1), num(b.heat_lost_days, 1));
    return r;
  })));
  if (hasMoney) {
    const pv = [];
    for (const f of Object.keys(SCENARIOS)) for (const [k, sc] of Object.entries(SCENARIOS[f])) {
      const p = s.pv[`${f}${k}`];
      if (p?.value_2050 != null) pv.push(`${sc.label}: ${num(p.value_2050)} to 2050 (of which climate change ${num(p.climate_value_2050)}), ${num(p.value_2100)} to 2100 (of which climate change ${num(p.climate_value_2100)})`);
    }
    if (pv.length) out.push(`\nPresent value of expected losses (damage plus disruption, from ${VAR.startYear}, discounted at the ${VAR.discountText}): ${pv.join("; ")}. ` +
      "The climate change part is the total minus today's annual loss held flat over the same years; the files also give the sums undiscounted.");
    const tl = s.by_horizon.today.tail_largest;
    if (tl) out.push(`Largest 1-in-100 event damage today: ${tl.name}, ${num(tl.loss)} (${pct(tl.pct, 1)} of value, ${HAZARDS.find((z) => z.id === tl.hazard)?.label ?? tl.hazard}). Event damages are not added across assets.`);
  }

  // ---- assets: overall score and impacts
  if (located.length) {
    const key = KEY_HORIZONS;
    const late = "ssp585_2050";
    out.push(`\n## Assets: overall score and impacts`);
    out.push(`Impacts are a year, today and in ${H[late].label}.`);
    out.push(`${SCORE_NOTE}\n`);
    const head = ["#", "Asset", "Country", "Type", ...key.map((k) => `Overall ${H[k].short}`), "Main hazards " + H[late].short,
      "Expected damage % of value", "Downtime days", "Working days lost to heat"];
    if (hasMoney) head.push("Annual loss");
    // by the assets' own values, not the total, which a mixed file may not have (c257, c265)
    if (valued) head.push("1-in-100 event damage today (after flood protection)",
      "1-in-200 event damage today, % of value to two significant figures (one event at this asset, after flood protection)");
    out.push(table(head, located.map((a) => {
      const today = a.risk.per.today, fut = a.risk.per[late];
      const drivers = a.overall[late].drivers.map((d) => HAZARDS.find((z) => z.id === d)?.short).filter(Boolean).join(", ") || "none counted above Low";
      const r = [a.i, a.name, a.country || "", a.class?.label || a.type || "", ...key.map((k) => band(a.overall[k].score)), drivers,
        `${pct(today.ead_pct, 3)} → ${pct(fut.ead_pct, 3)}`, `${num(today.downtime_days, 1)} → ${num(fut.downtime_days, 1)}`,
        `${num(today.heat_lost_days, 1)} → ${num(fut.heat_lost_days, 1)}`];
      if (hasMoney) r.push(today.annual_loss == null ? "n/a" : `${num(today.annual_loss)} → ${num(fut.annual_loss)}`);
      // an asset with no value is "n/a" in both, as the 1-in-100 column has it
      if (valued) r.push(...(today.tail_100_loss == null ? ["n/a", "n/a"] : [`${num(today.tail_100_loss)} (${pct(today.tail_100_pct, 1)})`, pct200(today.tail_200_pct, today.tail_100_pct)]));
      return r;
    })));
    if (valued) out.push(`\n${EVENT_ZEROS}`);

    // ---- hazard by hazard
    const views = ["today", "ssp585_2050", "ssp585_2100"];
    out.push(`\n## Hazard scores: ${views.map((k) => H[k].short).join(" → ")}`);
    out.push("Warming, rainfall and drought are changes from 1995-2014, so they have no score today (-). Sea level is where the asset stands in the coastal flood map of a future view, not a change, and has no score today either. Warming and sea level are not counted in the overall score.");
    out.push(table(["Asset", ...HAZARDS.map((z) => z.short)], located.map((a) =>
      [a.name, ...HAZARDS.map((z) => views.map((k) => a.scores[z.id]?.[k]?.score ?? "-").join("→"))])));

    // ---- what drives the High and Very high scores
    const ranked = [...located].sort((x, y) => y.overall[late].score - x.overall[late].score || y.risk.per[late].ead_pct - x.risk.per[late].ead_pct);
    const lines = [];
    for (const a of ranked.slice(0, 12)) {
      const hot = HAZARDS.filter((z) => !z.indicator && (a.scores[z.id]?.[late]?.score || 0) >= 4);
      if (!hot.length) continue;
      lines.push(`- **${a.name}**: ` + hot.map((z) => `${z.short} ${band(a.scores[z.id][late].score)} (${a.scores[z.id][late].text || "see the files"})`).join("; "));
    }
    if (lines.length) {
      out.push(`\n## Why the High and Very high scores (${H[late].label})`);
      out.push(lines.join("\n"));
      if (ranked.length > 12) out.push(`(First 12 assets by score; the files have every asset, hazard and view.)`);
    }
  }

  const order = orderLine(full.assets);   // hazards that score lower under a higher scenario (c178): a paragraph of its own
  if (order) out.push(`\n${order}`);
  const jump = jumpLine(full.assets);   // 90 m depths AFC does not rely on (c220): a paragraph of its own
  if (jump) out.push(`\n${jump}`);
  const centre = centreNote(full.assets);
  if (centre) out.push(`\n${centre}`);
  const street = streetNote(full.assets);
  if (street) out.push(`\n${street}`);
  const bad = full.assets.filter((a) => a.problem);
  if (bad.length) out.push(`\n## Not located\n` + bad.map((a) => `- ${a.name}: ${problemText(a)}`).join("\n"));
  if (full.dropped) out.push(`\n${full.dropped} row${full.dropped === 1 ? "" : "s"} had no name, address or coordinates and were skipped.`);

  // ---- files
  if (files?.length) {
    out.push(`\n## Files`);
    out.push(files.map((f) => `- ${f.label}: ${f.where}`).join("\n"));
    if (filesNote) out.push(filesNote);
  } else if (filesNote) {
    out.push(`\n${filesNote}`);
  }

  // ---- flags: the closing sentence goes first, so that it cannot join the last list item
  if (flags.list.length) {
    out.push(`\n## Flags`);
    out.push(PORTFOLIO_FLAG_COUNTS);
    out.push(flags.list.map((f) => `- ${f.note} (${f.assets} of ${flags.located} asset${flags.located === 1 ? "" : "s"}): ${viewGroups(f.views)}`).join("\n"));
  }

  // ---- method and limits
  out.push(`\n## Method and limits`);
  out.push("Indicative, desk-based screening at single points (90 m river flood grids, or 1 km where the 90 m map is not used, 1 km coastal flood grids and 25 km climate grids) with generic damage curves (wildfire: an assumed loss rate): " +
    "not a site-specific assessment, flood risk assessment, valuation or loss estimate, and not investment advice. " +
    "No surface water, groundwater or local flood defences beyond the FLOPROS protection standards, which lower flood damage and downtime but not the flood scores (on the coast, only where FLOPROS records a standard within 0.75 degree). Future flood damage assumes defences are raised to keep today's standard. Small rivers and streams are not in the river maps (the 90 m map models rivers that drain more than 500 km2), and Google's Earth Engine data catalogue advises that the 1 km maps are not suitable for flat lowland rivers (no backwater) or for assessing bridges, levees and weirs. Today's river map and the future ones come from different model runs, so a fall from Today is not to be read as less risk from the climate. Coastal maps leave out waves, and today's has no subsidence. A Very low coastal score means only that the 1 km map shows no 1-in-100-year flood at the point or within about 1 km; it can miss low built-up coasts, and a wet square can be too shallow, so check the national or local flood map. The local sea level figure can miss fast local sinking. Wind is tropical cyclones only: extratropical windstorms are not modelled. Hail, extreme cold, landslides and ground movement under the building are not screened either. Losses are the asset's own: those at suppliers, customers, utilities or other sites, or from a cut access road, power or water supply, are left out. Summed over the eastern United States (the Midwest included) and the Southern Great Plains (Kansas, Oklahoma and Texas), this method's wildfire damage is far above recorded building losses (methodology, section 7). Today's days above 35 C are counted on 25 km squares and can be fewer than a weather station there records: check the national weather service's record. Working days lost to heat count people's lost working time only: equipment that stops or runs below its rating in heat, and power output lost to warm cooling water or low water, are not counted, so for power stations, data centres, substations and process plant the figure is not a measure of the heat risk to the equipment. Future views are ensemble medians. " +
    (located.length ? "Other views (2030 and the SSP1-2.6, RCP2.6, RCP4.5 and RCP8.5 scenarios) are in the portfolio table above and in the files. " : "") + `Method, code and data licences: ${REPO}.`);
  out.push(`Data: ${SHORT_SOURCES}.`);
  out.push(`For a site-specific flood or climate risk assessment, Air & Flood Consultants: ${MCP_LINKS.quote}`);
  return out.join("\n");
}

// What a text-only client is told when the tool is called with no assets.
export function noAssetsText({ card }) {
  return [
    "No assets were passed, so nothing was screened.",
    card ? "If this client shows the result card, it now has an upload box for a CSV or Excel file (up to 250 assets)." : "",
    `To screen in this conversation, call screen_climate_risk again with an \`assets\` array of up to ${LIMITS.maxAssetsTool} items. ` +
      "Each needs a `name` and either `latitude` and `longitude` (decimal degrees) or an `address` (with town and country). " +
      "Optional: `type` (office, warehouse, data centre, plant...), `value` and `revenue` (same currency) for damage and value at risk in money, and `ref`. The damage share is applied to the whole `value`: ask what it covers if that is not clear (buildings, equipment and contents, land), pass it as given, and use one kind of value for all assets.",
    "If the user has a CSV or Excel file, read it and pass the rows in batches of up to 60, copying names, addresses and coordinates exactly. Never invent or guess a location.",
  ].filter(Boolean).join("\n");
}
