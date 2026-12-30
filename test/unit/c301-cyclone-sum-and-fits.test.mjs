// c301: METHODOLOGY says how the yearly cyclone sum treats storms more frequent than 1 in 10 years (A), which of the paper's
// two fitted half-damage speeds the engine uses (B), that the American Samoa estimate is for one district (C1) and that a
// method of the same kind as the 90 m future rule is published (C11). Words only: no number the engine returns changes.
// Every text is written out here, not read back from the document. Line breaks read as spaces.
import { readFileSync } from "node:fs";
import { STORM_RPS, assetClass, damageDowntimeDays, tcRegion, windDamageRatio, windImpact } from "../../src/impacts.js";
import { ok, eq } from "./check.mjs";

const EM_DASH = String.fromCharCode(0x2014);
const flat = (s) => s.replace(/\s+/g, " ").trim();
const times = (hay, needle) => hay.split(needle).length - 1;
const raw = readFileSync(new URL("../../docs/METHODOLOGY.md", import.meta.url), "utf8");
const method = flat(raw);
const references = flat(raw.slice(raw.indexOf("\n## References")));
const added = [];                                  // every new text, for the em dash check

// ---------------------------------------------------------------- A. storms more frequent than 1 in 10 years
{
  const A = "- **Cyclone damage: storms more frequent than 1 in 10 years** (added December 2026; no figure changed). STORM's maps of the wind at a fixed return period start at 10 years (Bloemendaal et al. 2020b, Table 4, p. 9). The engine reads seven of them, at 10, 20, 50, 100, 200, 500 and 1000 years, and turns each wind into damage. The yearly figure is the area under the damage against its yearly chance, with straight lines between the points (the trapezoid rule). Everything rarer than 1 in 1000 years counts with the 1000-year damage. At the frequent end the engine adds a point of its own: no damage at a 1-in-2-year chance. So storms between 2 and 10 years count for a fifth of the 10-year damage ((1/2 - 1/10) / 2 = 0.2), and more frequent ones for nothing. Where the 10-year wind is at or below the damage threshold (22.6 m/s as a 10-minute wind), this stretch adds nothing. The downtime days are summed in the same way. - *Where the 2 years comes from.* It is AFC's assumption. AFC looked for a published source for cyclone wind and found none. - *Published practice, as far as AFC has read it, is different.* The study behind the damage curve works from storms, not from return periods. It simulates the damage of every storm track in its record of 1980 to 2017 and gives the yearly average (Eberenz et al. 2021, pp. 395 and 400), so it needs no such point. The study closest to the engine takes STORM's maps and Eberenz et al.'s curves for 48 small island states and territories. It sums by the trapezoid rule from 10 to 1000 years only, so it counts nothing more frequent than 10 years (Bloemendaal and Koks 2022, pp. 128 and 129, equation 6.1). A study of power grids in Southeast and East Asia goes the other way: it extends STORM's winds to 1, 2 and 5 years, partly because winds below the 10-year level can also do substantial damage to the grid (Ye et al. 2024, p. 496). Neither describes a point of no damage at 2 years. For river floods, Ward et al. (2013, pp. 3 and 4) do set the impact to zero at 2 years, on the assumption that such a flood stays in the channel. That reason does not carry over to wind. - *How much rests on it.* In AFC's own check in December 2026, the yearly cyclone damage of an office in today's climate was 1% of its value or more at 17 of 43 island towns, each given with its own country code. At those 17 this stretch was between 12% (Port-au-Prince) and 49% (Saipan) of the figure. The 17 are San Juan, Port-au-Prince, Santo Domingo, Hagatna, Saipan, Charlotte Amalie, Road Town, The Valley, Philipsburg, Marigot, Gustavia, Basseterre, St John's, Brades, Roseau, Castries and Kingstown. They are not 17 separate tests: the last twelve lie close together in the Virgin Islands and the Lesser Antilles. The count is a close one: Kingstown reads 1.011%, and Cockburn Town (0.9996%) and Bridgetown (0.989%) fall just short. - *What is not known.* Whether the assumption makes the figure too high or too low.";
  const POINTER = "Section 5 says how the damages at the return periods are summed to a yearly figure (\"Cyclone damage: storms more frequent than 1 in 10 years\").";
  const REFS = [
    "- Bloemendaal, N. and Koks, E. E. (2022) Current and Future Tropical Cyclone Wind Risk in the Small Island Developing States. In: Collins, J. M. and Done, J. M. (eds) *Hurricane Risk in a Changing Climate*, Hurricane Risk 2, 121-142. Springer. doi:10.1007/978-3-031-08568-0_6.",
    "- Ward, P. J. et al. (2013) Assessing flood risk at the global scale: model setup, results, and sensitivity. *Environmental Research Letters* 8, 044019. doi:10.1088/1748-9326/8/4/044019.",
    "- Ye, M. et al. (2024) Risk of Tropical Cyclones and Floods to Power Grids in Southeast and East Asia. *International Journal of Disaster Risk Science* 15, 494-507. doi:10.1007/s13753-024-00573-7.",
  ];
  added.push(A, POINTER, ...REFS);
  eq(times(method, A), 1, "c301 A: the bullet is in METHODOLOGY once");
  const between = method.slice(method.indexOf("- **Wildfire loss given fire**"), method.indexOf("### What the damage figures assume about the building"));
  ok(between.includes(`can lose far more than 11%. ${A}`) && between.trim().endsWith(A), "c301 A: it stands between the wildfire bullet and the heading on the building");
  const winds = flat((raw.split("- **Cyclone winds.**")[1] || "").split("- **Wildfire.**")[0]);
  eq([times(method, POINTER), winds.includes(`(Bloemendaal et al. 2020b). ${POINTER}`)], [1, true], "c301 A: the pointer is once, inside the bullet on cyclone winds");
  eq(REFS.map((r) => times(references, r)), [1, 1, 1], "c301 A: the three references are in the list once each");
  const bullet = between.slice(between.indexOf("- **Cyclone damage: storms"));
  ok(bullet.length > 0 && !bullet.includes("L046"), "c301 A: the bullet names no lab");

  // the engine does what the bullet says: a wind at 10 years only counts 0.2 (the tie) + 0.025 (the next stretch) of its damage
  eq(STORM_RPS, [10, 20, 50, 100, 200, 500, 1000], "c301 A: the seven return periods");
  const office = assetClass("office");
  const one = windImpact([31.3, 0, 0, 0, 0, 0, 0], { cls: office, vHalf: 66.3 });
  const dr = windDamageRatio(31.3 / 0.88, 66.3);
  ok(dr > 0 && Math.abs(one.ead - 0.225 * dr) < 1e-12, `c301 A: damage of a 10-year wind alone is 0.225 of its ratio (${one.ead})`);
  ok(damageDowntimeDays(dr, office) > 0 && Math.abs(one.downtime_days - 0.225 * damageDowntimeDays(dr, office)) < 1e-12, `c301 A: the downtime days are summed the same way (${one.downtime_days})`);

  // the figures the bullet prints, from the winds at three towns
  const towns = [
    ["San Juan", 66.3, [31.3, 37.3, 43.8, 47.2, 49.9, 53.8, 56.4], 0.01379, "20.5"],
    ["Port-au-Prince", 66.3, [29.1, 34.9, 42.2, 46.4, 50.7, 54.2, 56.0], 0.010234, "11.6"],
    ["Saipan", 64.1, [38.4, 42.4, 46.1, 48.2, 49.9, 51.8, 53.4], 0.037599, "49.2"],
  ];
  for (const [town, vHalf, w, ead, share] of towns) {
    const r = windImpact(w, { cls: office, vHalf });
    ok(Math.abs(r.ead - ead) < 1e-5, `c301 A ${town}: yearly damage ${r.ead}, want ${ead}`);
    eq((100 * 0.2 * windDamageRatio(w[0] / 0.88, vHalf) / r.ead).toFixed(1), share, `c301 A ${town}: the share of the stretch between 2 and 10 years, %`);
  }
}

// ---------------------------------------------------------------- B. the paper's two fits
{
  const CLAUSE = "The half-damage speeds are Table A2's, column (c), for 1-minute wind; column (b) is the paper's other fit (\"The paper's two fits\", below).";
  const TEXT = "- **The paper's two fits, and the one the engine uses** (added December 2026; no figure changed). Eberenz et al. (2021) fit the half-damage speed in two ways, for each region and for the global fit, to the reported damage of 473 events of 1980 to 2017, counted by storm and country (section 2.3, pp. 397 and 398; Table A2, p. 410). Column (c) makes the total simulated damage equal the total reported. Column (b) makes the spread between single events as small as it can be, with every event counted alike. The engine uses column (c). - *Why column (c).* The paper calls it the most appropriate for risk at an aggregated level (section 5.1, p. 405), and names the yearly average damage as such a figure (section 5.2, p. 406). It speaks of whole regions, not of one asset. - *How far apart they are.* Column (b) is lower in every region, so it gives more damage at every wind above 25.7 m/s. At 1-minute winds of 35 and 50 m/s the gap is smallest in the United States and Canada (1.2 times at both) and largest in the Philippines (21 and 20 times). - *Beside reported damage.* With column (b) the total simulated damage of those events is above the total reported in every region, by 1.16 to 16.44 times (last column below). For that reason AFC does not read the pair as a low and a high estimate for a site. The paper itself prints its yearly damage under both fits (Table 1, p. 401), and in three of the nine regions the reported yearly figure lies between the two: the United States and Canada, the Philippines and mainland China (the South Indian Ocean's figures are printed too coarsely to tell). - *What the gap says.* The paper compares the half-damage speeds of the two fits, which are 3 to 104 m/s apart (p. 400), and not the damage. It takes a wide gap as a sign that a region's fit is less firm, and finds the fits least firm in the Philippines, mainland China and the WP4 group (pp. 400 and 405). Oceania's speeds are 14 m/s apart and WP4's 55, though the damage at 35 m/s differs more in Oceania. - *Single storms.* Column (c)'s curves are the flatter ones. The paper warns that with them the damage of single events can be far underestimated (section 5.1, p. 405).";
  // Table A2's two speeds, one country of the region, then as printed: damage at 35 m/s (c), (b), (b) over (c), the same at
  // 50 m/s, and Table A2's simulated over reported total with (b)
  const ROWS = [
    ["NA1, Caribbean, Central America and Mexico", "MX", "66.3", "59.6", ["1.19", "2.02", "1.7"], ["17.7", "26.9", "1.5"], "1.44"],
    ["NA2, United States and Canada", "US", "89.2", "86.0", ["0.31", "0.37", "1.2"], ["5.3", "6.1", "1.2"], "1.16"],
    ["NI, North Indian Ocean", "IN", "70.8", "58.7", ["0.87", "2.19", "2.5"], ["13.5", "28.5", "2.1"], "2.03"],
    ["OC, Oceania", "AU", "64.1", "49.7", ["1.40", "5.50", "3.9"], ["20.2", "50.9", "2.5"], "2.31"],
    ["SI, South Indian Ocean", "MG", "52.4", "46.8", ["4.05", "7.89", "1.9"], ["43.0", "60.4", "1.4"], "1.80"],
    ["WP1, South East Asia", "VN", "66.4", "56.7", ["1.18", "2.63", "2.2"], ["17.5", "32.5", "1.9"], "2.05"],
    ["WP2, Philippines", "PH", "188.4", "84.7", ["0.019", "0.39", "21"], ["0.33", "6.5", "20"], "16.44"],
    ["WP3, mainland China", "CN", "112.8", "80.2", ["0.12", "0.49", "4.1"], ["2.1", "8.1", "3.8"], "3.83"],
    ["WP4, Japan, South Korea, Taiwan, Hong Kong and Macao", "JP", "190.5", "135.6", ["0.018", "0.061", "3.4"], ["0.32", "1.07", "3.3"], "3.35"],
    ["Global fit", "", "110.1", "73.4", ["0.13", "0.74", "5.5"], ["2.3", "11.7", "5.0"], "4.84"],
  ];
  const lines = [
    "| Region | Half-damage speed, m/s: (c), used | (b) | Damage at a 1-minute wind of 35 m/s, % of value: (c) | (b) | (b) over (c) | Damage at a 1-minute wind of 50 m/s, % of value: (c) | (b) | (b) over (c) | Simulated over reported total with (b) |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ...ROWS.map(([name, , c, b, at35, at50, total]) => `| ${[name, c, b, ...at35, ...at50, total].join(" | ")} |`),
  ];
  added.push(CLAUSE, TEXT, ...lines);
  eq([times(method, CLAUSE), times(method, TEXT)], [1, 1], "c301 B: the clause and the bullet are in METHODOLOGY once each");
  const table = lines.map((l) => `  ${l}`).join("\n");
  eq(times(raw.replace(/\r\n/g, "\n"), `(section 5.1, p. 405).\n\n${table}\n- **Wildfire and heat.**`), 1, "c301 B: the ten-row table is once, inside the bullet, each row on one line, before wildfire and heat");
  const bullet = method.slice(method.indexOf("- **The paper's two fits"), method.indexOf("- **Wildfire and heat.**"));
  eq([bullet.includes("range"), bullet.includes("AFC does not read the pair as a low and a high estimate for a site")], [false, true], "c301 B: no \"range\" for the pair, and the point is AFC's reading");
  eq(["the United States and Canada", "the Philippines", "mainland China"].filter((s) => !bullet.includes(s)), [], "c301 B: the three regions of the paper's Table 1 are named");

  // the engine uses column (c)
  eq(ROWS.map(([, iso]) => tcRegion(iso, "").v_half), ROWS.map(([, , c]) => Number(c)), "c301 B: column (c) is what the engine gives one country of each region");

  // the damages and ratios, from the engine's curve, rounded as printed
  const like = (x, printed) => x.toFixed((printed.split(".")[1] || "").length);
  for (const [name, , c, b, at35, at50] of ROWS) {
    for (const [wind, printed] of [[35, at35], [50, at50]]) {
      const used = windDamageRatio(wind, Number(c)), other = windDamageRatio(wind, Number(b));
      eq([like(100 * used, printed[0]), like(100 * other, printed[1]), like(other / used, printed[2])], printed, `c301 B ${name} at ${wind} m/s`);
    }
  }
  eq(ROWS.filter(([, , c, b]) => !(Number(b) < Number(c))).map(([name]) => name), [], "c301 B: column (b) is lower in all ten rows");
  const gaps = ROWS.slice(0, 9).map(([, , c, b]) => Number(c) - Number(b));
  eq([Math.round(Math.min(...gaps)), Math.round(Math.max(...gaps))], [3, 104], "c301 B: the speeds of the nine regions are 3 to 104 m/s apart");
}

// ---------------------------------------------------------------- C1. the American Samoa estimate
{
  const C1 = "The estimate AFC has there is for the district of eastern Tutuila; it has none for the Manu'a Islands.";
  added.push(C1);
  eq([times(method, C1), times(method, `as one given by its own code already did. ${C1}`)], [1, 1], "c301 C1: the sentence follows the exception on American Samoa, once");
}

// ---------------------------------------------------------------- C11. a published method of the same kind
{
  const RULE = "Kimura et al. (2023, p. 1631) publish a method of the same kind: they keep the depths of a present-day map and take only the change in return period from climate models. There, each of nine CMIP6 models (p. 1629) gives the change from its own past to its own future, so a model's own bias matters less (p. 1635). Here the change comes from Aqueduct's two sets of depth curves, the 1980 one and the view's, which are different model runs, so a difference between the runs stays in it. The paper judges its method by whether the maps follow the models' own change (pp. 1635 to 1638), not against observed floods, so it does not validate the engine's rule.";
  const SEVEN = "The return-period shift is AFC's own rule; section 4 (rule 3) names a published method of the same kind.";
  const REF = "- Kimura, Y., Hirabayashi, Y., Kita, Y., Zhou, X. and Yamazaki, D. (2023) Methodology for constructing a flood-hazard map for a future climate. *Hydrology and Earth System Sciences* 27, 1627-1644. doi:10.5194/hess-27-1627-2023.";
  added.push(RULE, SEVEN, REF);
  eq([times(method, RULE), times(method, SEVEN), times(references, REF)], [1, 1, 1], "c301 C11: the sentences, the section 7 clause and the reference are once each");
  const three = method.slice(method.indexOf("3. *A future view.*"), method.indexOf("4. *The asset's cell.*"));
  ok(three.includes(`no published method validates it. ${RULE}`), "c301 C11: rule 3 still says no published method validates it, then names the method");
}

eq(added.filter((s) => s.includes(EM_DASH)).map((s) => s.slice(0, 60)), [], "c301: no em dash in any new text");
