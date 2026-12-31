// Damage, disruption and value at risk for one asset (v2, 4 Dec 2026). Pure functions: every number the card and the
// exports show comes from here, so the method page and the tests describe exactly this.
//
// Sources (see docs/METHODOLOGY.md and DATA-LICENCES.md for the sources, licences and checks):
//   flood damage     JRC global flood depth-damage database (spreadsheet of 30 October 2017, JRC105688); method and
//                    tables in Huizinga et al. (2017); x 0.6 for the damageable share; 0 at 0 m for every curve
//   flood downtime   FEMA Hazus Flood Technical Manual 2.1, Table 14.12 (restoration time), Table 14.16 (recapture);
//                    data centres take no recapture (AFC judgement)
//   wind damage      Emanuel (2011) impact function with Eberenz et al. (2021) regional v_half (TDR calibration)
//   wind downtime    FEMA Hazus Hurricane Technical Manual 4.2.3, loss-of-use curve and Table 8-15 multipliers
//   heat             Foster et al. (2021) physical work capacity versus WBGT, shifted by work intensity (AFC assumption)
//   wildfire         11% loss given fire, an AFC screening assumption (METHODOLOGY section 5)
//   discounting      HM Treasury Green Book declining schedule (VAR.discount in config.js)
import { VAR } from "./config.js";

export const FLOOD_RPS = [2, 5, 10, 25, 100, 1000];
export const STORM_RPS = [10, 20, 50, 100, 200, 500, 1000];
export const DAMAGEABLE = 0.6;          // assumption, after JRC's advice (report p. 62): 40% of the value is never damaged by a flood (METHODOLOGY section 5)

// ---------------------------------------------------------------- asset classes
// type text -> class. occ picks the JRC curve; months are Hazus Table 14.12 full restoration months (physical mid-point
// + dry-out, inspections and permits, contractor availability and hazmat where the table prints them) for flood depth
// bands 0-1.2 m, 1.2-2.4 m, 2.4-3.7 m and total loss. Total loss is 12 + 6 months (IND5 + 2 hazmat) for the banded classes;
// industrial and agricultural have one Hazus row for any depth, which fills the three depth bands; their total loss takes
// 18 months, AFC's reading of Hazus section 14.2.9 (a building at 50% damage is rebuilt in 12 + 6 months), not a printed
// Hazus value: Table 14.12 gives these classes no total-loss line.
// A total loss never takes less than the repair at the same depth: that is an AFC assumption (Hazus prints 18 months for
// the rebuild). recapture is Hazus's share of lost output made up later, except for data centres, which take none: an AFC
// judgement (5 December 2026), not Hazus, whose IND5 class gives 98%; a data centre's lost hours of service are not made up
// later. heat is the work intensity and the share of working time in conditioned space.
// Hospitals (COM6): Hazus prints one physical figure per band (18 and 24 months) and no row above 8 ft, so
// 2.4-3.7 m repeats the 4-8 ft figure; with the same add-ons that gives 24 and 30 months. Total loss is 24
// months (Hazus 14.2.9), and the 24-month cap below applies. Clinics and medical offices (COM7) take the office row.
// Care and nursing homes (RES6) take the Hazus RES5/RES6 row, which has the same months as offices and clinics, and RES6
// recapture 0.6 (Table 14.16); their damage curve, wind multipliers and heat are residential's (AFC judgement, c034).
const CLASSES = [
  { key: "hotel", re: /hotel|lodg|hospitalit(?:y|ies)|resort/i, label: "Hotel", occ: "com", hazus: "RES4",
    months: [12.5, 16, 18, 18], recapture: 0.6, wind: [0, 0, 0.5, 1, 1], heat: { intensity: "light", conditioned: 0.9 } },
  { key: "data_centre", re: /data[- ]?cent|\bco-?lo(?:cation)?s?\b|\bservers?\b|\bdc\b.*\b(?:data|hosting|hyperscale)\b|\b(?:data|hosting|hyperscale)\b.*\bdc\b|\bhyperscale(?:rs?)?\b/i, label: "Data centre", occ: "ind", hazus: "IND5",
    months: [18, 24, 33, 20], recapture: 0, wind: [0.5, 0.2, 0.2, 0.3, 0.4], heat: { intensity: "light", conditioned: 0.9 } },
  { key: "warehouse", re: /(?<!retail )warehouse|logistic|(?<!\b(?:electricity|electrical|power|energ(?:y|ies))[- ]|\b(?:electricity|electrical|power|energ(?:y|ies))[- ](?:(?:generation|transmission)(?:,? ?(?:and|&|\+|plus) ?|, ?))+)distribution(?! substation)|\b(?:electrical|energ(?:y|ies))[- ]distribution(?![- ](?:substation|site|network|system))|depot|wholesale|(?<!\b(?:battery|batteries|energ(?:y|ies)|electricity|power|pumped|hydro|solar|wind|pv|photovoltaics?|agripv|agrivoltaics?|renewables?)[- ]|\b(?:solar|wind|pv|photovoltaics?|agripv|agrivoltaics?|renewables?)\)?(?:[- ](?:power|energ(?:y|ies)))?(?:[- ](?:panel|turbine|array|site|project|plant|station|system|facilit(?:y|ies)|installation|generation)s?){0,2}\)?(?:[- ]?(?:farm|park)s?)?[- ]?(?:and|with|plus|&|\+)[- ]?(?:an? )?(?:(?:on[- ]?site|co[- ]?located) )?)storage|fulfil|cold store/i, label: "Warehouse and logistics", occ: "ind", hazus: "COM2",
    months: [16, 22, 31, 18], recapture: 0.87, wind: [0.5, 0.1, 0.2, 0.3, 0.4], heat: { intensity: "moderate", conditioned: 0.25 } },
  { key: "care_home", re: /\b(?:care|nursing)[- ]homes?\b|\bresidential cares?\b/i, label: "Care and nursing home", occ: "res", hazus: "RES6",
    months: [14, 18.5, 25, 18], recapture: 0.6, wind: [0, 0, 0.5, 1, 1], heat: null },
  { key: "residential", re: /\bresid|\bhomes?\b|\bhouses?\b|housing|\bflats?\b|apartment|dwelling|condo/i, label: "Residential", occ: "res", hazus: "RES3",
    months: [12.5, 16, 18, 18], recapture: 0, wind: [0, 0, 0.5, 1, 1], heat: null },
  { key: "industrial", re: /industr|factory(?! outlet)|manufactur|(?<!\bagriculture\b[^a-z]*)\bplants?\b|\bplants?\b(?![- ]product(?:s|ion)?\b)|chemical|refiner|mill(?:s|ing)?\b|works|foundry|\bmines?\b|\bmining\b|\bminerals?\b|\bports?\b|seaport|airport|heliport|freeport|\bexport processing\b|terminal|power|utility(?![- ]room)|substation|energy(?![- ]storage)|(?<!\bagri(?:pv|voltaics?)?\b.*)\b(?:solar|wind|pv|photovoltaic)(?:[- ](?:panel|turbine)s?)?\)?[- ]?(?:farm|park)s?\b|\btank ?farms?\b|(?<!\b(?:with|agri(?:pv|voltaics?)?)\b.*|\b(?:agri|farm|winery|wineries|vineyard|crop|orchard|plantation|greenhouse|smallholding|retail|shop|store(?!y)|mall|supermarket|outlet|hospital|clinic|health|medical|office|headquarter|hq|commercial|campus|superstore|bookshop|megamall|polyclinic)[a-z]*(?:[- ](?:(?:building|block|park|centre|center|site|unit)s?|complex(?:es)?))?(?:[- ](?:and|plus)\b|[- ]?[&+]).*)\b(?:(?:battery|batteries|energy|electricity|pumped|hydro|solar|wind|pv|photovoltaics?|renewables?)[- ]storages?|(?:electricity|electrical)[- ](?:(?:generation|transmission)(?:,? ?(?:and|&|\+|plus) ?|, ?))*distribution|bess(?:es|s)?|(?:solar|wind|pv|photovoltaics?|renewables?)\)?(?:[- ](?:power|energy))?(?:[- ](?:panel|turbine|array|site|project|plant|station|system|facilit(?:y|ies)|installation|generation)s?){0,2}\)?(?:[- ]?(?:farm|park)s?)?[- ]?(?:and|with|plus|&|\+).*\b(?:storages?|bess(?:es|s)?))\b/i,
    label: "Industrial", occ: "ind", hazus: "IND1", months: [6, 6, 6, 18], recapture: 0.98, wind: [0.5, 0.5, 1, 1, 1], heat: { intensity: "moderate", conditioned: 0.5 } },
  { key: "agricultural", re: /agri|farm|winery|vineyard|crop|orchard|plantation|greenhouse|smallholding/i, label: "Agricultural", occ: "ind", hazus: "AGR1",
    months: [6.5, 6.5, 6.5, 18], recapture: 0.75, wind: [0, 0, 0.05, 0.1, 0.2], heat: { intensity: "heavy", conditioned: 0 } },
  { key: "retail", re: /retail|shop|store(?!y)|\b(?:mega|super|mini)?malls?\b|supermarket|outlet/i, label: "Retail", occ: "com", hazus: "COM1",
    months: [16, 22, 31, 18], recapture: 0.87, wind: [0.5, 0.1, 0.1, 0.3, 0.4], heat: { intensity: "light", conditioned: 0.9 } },
  { key: "hospital", re: /hospital(?!ity)/i, label: "Hospital", occ: "com", hazus: "COM6",
    months: [24, 30, 30, 24], recapture: 0.6, wind: [0.5, 0.1, 0.5, 0.5, 0.5], heat: { intensity: "light", conditioned: 0.9 } },
  { key: "healthcare", re: /clinic|health|medical|care home/i, label: "Clinic and medical office", occ: "com", hazus: "COM7",
    months: [14, 18.5, 25, 18], recapture: 0.6, wind: [0.5, 0.1, 0.5, 0.5, 0.5], heat: { intensity: "light", conditioned: 0.9 } },
  { key: "office", re: /office|bank|headquarter|\bhq\b|professional|commercial|campus/i, label: "Office", occ: "com", hazus: "COM4",
    months: [14, 18.5, 25, 18], recapture: 0.9, wind: [0.5, 0.1, 0.1, 0.2, 0.3], heat: { intensity: "light", conditioned: 0.9 } },
];
const DEFAULT_CLASS = { ...CLASSES.find((c) => c.key === "office"), key: "assumed_office", label: "Office (assumed: no type given)" };
// Same office constants and key as DEFAULT_CLASS: only the label differs, for a type that was given and matches no class.
const UNRECOGNISED_CLASS = { ...DEFAULT_CLASS, label: "Office (assumed: type not recognised)" };

// Tried only when no pattern in CLASSES matches, so a text that has a class cannot lose it here (c306). Plurals whose
// singular is a class word, and names that say what is made on the site. The placing is AFC's judgement.
// "storages" and "BESSs" are not here: the industrial pattern reads them itself, so that each takes the same rule for a
// battery that belongs to another site as its singular does (c310).
const LATE_WORDS = [
  ["data_centre", /\b(?:data|hosting)\b.*\bdcs\b|\bdcs\b.*\b(?:data|hosting)\b|\bhyperscales\b/i],
  ["industrial", /factories|foundries|^(?:(?:water|electric(?:ity)?|gas|public)[- ])?utilities|\benergies\b|\bminings\b|\b(?:food|beverages?|drinks?|paper|forest products?|textiles?|apparel|luxury goods?|automotive|electrical equipment|machinery|construction materials?|oil|gas)[- ]production\b|^construction materials?$|^oil(?:,| and| &) gas(?:(?:,| and| &) consumable fuels)?$/i],
  ["agricultural", /wineries|\baquaculture\b|\blivestock[- ]production\b/i],
  ["office", /\bhqs\b/i],
];
const lateClass = (t) => {
  const hit = LATE_WORDS.find(([, re]) => re.test(t));
  return hit && CLASSES.find((c) => c.key === hit[0]);
};

export function assetClass(type) {
  const t = String(type || "").trim();
  if (!t) return DEFAULT_CLASS;
  return CLASSES.find((c) => c.re.test(t)) || lateClass(t) || UNRECOGNISED_CLASS;
}
export const CLASS_LIST = CLASSES.map(({ key, label, hazus, occ, recapture }) => ({ key, label, hazus, occ, recapture }));

// ---------------------------------------------------------------- flood depth-damage (JRC, raw fractions)
// Points: the JRC database (copy_of_global_flood_depth-damage_functions__30102017.xlsx, JRC repository record
// JRC105688), tab "Damage functions", read by AFC in December 2026 (no copy kept) and checked on 15 December 2026
// against the copies in CLIMADA Petals and OS-Climate physrisk. They match the report's Tables 3-1 to 3-13
// (Huizinga et al. 2017) to rounding, apart from the 0 m points below and North America industry, where Table 3-12
// is lower by up to 0.031 at 0.5 to 4 m; the engine follows the database. Europe (the database's October 2017
// update) has no printed table (report Figures F-3, F-5, F-7). AFC departure, by choice (c093): every curve is 0 at 0 m. The database
// gives North America 0.202 (res), 0.018 (com) and 0.026 (ind) at "0 m", from Hazus functions, averaged for res with
// two Canadian ones (report p. 16, Figure 3-8); the report puts it down to houses with basements (footnote 5, p. 9).
// Table 3-3 prints 0.04 for Oceania res at 0 m; the database has 0. See docs/METHODOLOGY.md section 5.
const DEPTHS = [0, 0.5, 1, 1.5, 2, 3, 4, 5, 6];
const JRC = {
  res: {
    EU: [0, 0.25, 0.4, 0.5, 0.6, 0.75, 0.85, 0.95, 1],
    NA: [0, 0.443, 0.583, 0.683, 0.784, 0.854, 0.924, 0.959, 1],
    CS: [0, 0.491, 0.711, 0.842, 0.949, 0.984, 1, 1, 1],
    AS: [0, 0.327, 0.494, 0.617, 0.721, 0.87, 0.931, 0.984, 1],
    AF: [0, 0.22, 0.378, 0.531, 0.636, 0.817, 0.903, 0.957, 1],
    OC: [0, 0.475, 0.64, 0.715, 0.788, 0.929, 0.967, 0.983, 1],
  },
  com: {
    EU: [0, 0.15, 0.3, 0.45, 0.55, 0.75, 0.9, 1, 1],
    NA: [0, 0.239, 0.374, 0.466, 0.552, 0.687, 0.822, 0.908, 1],
    CS: [0, 0.611, 0.84, 0.924, 0.992, 1, 1, 1, 1],
    AS: [0, 0.377, 0.538, 0.659, 0.763, 0.883, 0.942, 0.981, 1],
    OC: [0, 0.239, 0.481, 0.674, 0.865, 1, 1, 1, 1],
    GL: [0, 0.323, 0.507, 0.635, 0.744, 0.864, 0.933, 0.978, 1],   // the database's global curve (not printed in the report); equals the mean of the five curves above to 3 decimals
  },
  ind: {
    EU: [0, 0.15, 0.27, 0.4, 0.52, 0.7, 0.85, 1, 1],
    NA: [0, 0.323, 0.511, 0.637, 0.74, 0.86, 0.937, 0.98, 1],
    CS: [0, 0.667, 0.889, 0.947, 1, 1, 1, 1, 1],
    AS: [0, 0.283, 0.482, 0.629, 0.717, 0.857, 0.909, 0.955, 1],
    AF: [0, 0.063, 0.247, 0.403, 0.494, 0.685, 0.919, 1, 1],
    GL: [0, 0.297, 0.48, 0.603, 0.694, 0.82, 0.923, 0.987, 1],   // the database's global curve (not printed in the report); equals the mean of the five curves above to 3 decimals
  },
};
export const CONTINENT_LABEL = { EU: "Europe", NA: "North America", CS: "Central and South America", AS: "Asia", AF: "Africa", OC: "Oceania", GL: "global" };

// Natural Earth continent / subregion -> JRC region
export function jrcRegion(continent, subregion) {
  const c = String(continent || ""), s = String(subregion || "");
  if (/Central America|Caribbean/.test(s) || c === "South America") return "CS";
  if (c === "North America") return "NA";
  if (c === "Europe") return "EU";
  if (c === "Asia") return "AS";
  if (c === "Africa") return "AF";
  if (c === "Oceania") return "OC";
  return "GL";
}

function curve(occ, region) {
  const t = JRC[occ];
  if (t[region]) return { pts: t[region], region };
  if (t.GL) return { pts: t.GL, region: "GL" };
  // residential has no global curve: mean of the continents
  const keys = Object.keys(t);
  return { pts: DEPTHS.map((_, i) => keys.reduce((s, k) => s + t[k][i], 0) / keys.length), region: "GL" };
}

export function floodDamageRatio(depth, occ, region) {
  if (!(depth > 0)) return 0;
  const { pts } = curve(occ, region);
  const d = Math.min(6, depth);
  let i = 0;
  while (i < DEPTHS.length - 2 && d > DEPTHS[i + 1]) i++;
  const f = pts[i] + ((pts[i + 1] - pts[i]) * (d - DEPTHS[i])) / (DEPTHS[i + 1] - DEPTHS[i]);
  return DAMAGEABLE * f;
}

export function floodDowntimeDays(depth, cls, dr) {
  if (!(depth > 0)) return 0;
  const m = cls.months;
  const band = depth < 1.2 ? 0 : depth < 2.4 ? 1 : 2;   // repair band: 3.7 m and deeper uses the 2.4-3.7 m repair figure
  let months = m[band];
  if (depth >= 3.7 || dr >= 0.5) months = Math.max(months, m[3]);   // Hazus: at 50% damage the building is rebuilt; AFC assumption: never sooner than the repair
  const ramp = depth < 0.6 ? depth / 0.6 : 1;           // Hazus applies restoration above about 10% damage
  return Math.min(24, months) * 30.4 * ramp;
}

// Trapezoidal integration over annual exceedance probability. pts: [{p, v}] in any order; zero beyond the most
// frequent point, constant v beyond the rarest (the rare-end tail).
export function integrate(pts) {
  const s = pts.filter((x) => x.p > 0).sort((a, b) => b.p - a.p);
  if (!s.length) return 0;
  let t = 0;
  for (let i = 0; i < s.length - 1; i++) t += (s[i].p - s[i + 1].p) * (s[i].v + s[i + 1].v) / 2;
  return t + s[s.length - 1].p * s[s.length - 1].v;
}

// Depth at return period rp, interpolated in log(return period) between the mapped ones.
function depthAt(rp, depths) {
  if (rp <= FLOOD_RPS[0]) return depths[0];
  for (let i = 0; i < FLOOD_RPS.length - 1; i++) {
    if (rp <= FLOOD_RPS[i + 1]) {
      const w = Math.log(rp / FLOOD_RPS[i]) / Math.log(FLOOD_RPS[i + 1] / FLOOD_RPS[i]);
      return depths[i] + w * (depths[i + 1] - depths[i]);
    }
  }
  return depths[depths.length - 1];
}

// depths: metres at FLOOD_RPS (null = no data, treated as dry). protection: return period the defences hold to
// (0 = none). duration: days a flood lasts at the asset (assumption: river 3, coastal 1). d200: the 200-year depth where it is
// known (the 90 m river map); else it is read between the 100 and 1000-year depths, as a protection standard is (c085). It goes
// into dr200 only, never into the integration: 200 years is not one of FLOOD_RPS.
export function floodImpact(depths, { cls, region, protection = 0, duration = 3, d200 = null }) {
  const d = depths.map((x) => (x > 0 ? x : 0));
  if (!d.some((x) => x > 0)) return { ead: 0, ead_unprotected: 0, downtime_days: 0, days_affected: 0, dr100: 0, dr200: 0, d100: 0, protection };
  const pts = (useProt) => {
    const S = useProt ? protection : 0;
    const out = [];
    FLOOD_RPS.forEach((rp, i) => { if (rp > S) out.push({ rp, depth: d[i] }); });
    if (S > FLOOD_RPS[0]) out.push({ rp: S, depth: depthAt(S, d) });          // defences overtopped at their standard
    return out;
  };
  const calc = (useProt) => {
    const P = pts(useProt);
    const dmg = integrate(P.map((x) => ({ p: 1 / x.rp, v: floodDamageRatio(x.depth, cls.occ, region) })));
    const dt = integrate(P.map((x) => {
      const dr = floodDamageRatio(x.depth, cls.occ, region);
      return { p: 1 / x.rp, v: floodDowntimeDays(x.depth, cls, dr) };
    }));
    const wet = P.filter((x) => x.depth > 0.1).sort((a, b) => a.rp - b.rp)[0];
    return { ead: dmg, downtime: dt, pAffected: wet ? 1 / wet.rp : 0 };
  };
  const prot = calc(true), unprot = calc(false);
  const d100 = d[FLOOD_RPS.indexOf(100)];
  return {
    ead: prot.ead, ead_unprotected: unprot.ead,
    downtime_days: prot.downtime, days_affected: prot.pAffected * duration,
    d100, dr100: protection >= 100 ? 0 : floodDamageRatio(d100, cls.occ, region), protection,
    // never less than at 100 years: a rarer flood can't be the shallower one, so a fall in the maps is a fault of the maps
    dr200: protection >= 200 ? 0 : floodDamageRatio(Math.max(d100, d200 ?? depthAt(200, d)), cls.occ, region),
  };
}

// ---------------------------------------------------------------- river flood depths from the JRC 90 m maps
// The JRC/CEMS maps (v2.1.2) give today's depth at these return periods. They have no future, so a future view keeps
// Aqueduct's own change by a return-period shift on Aqueduct's 1 km curve (docs/METHODOLOGY.md, "River flood at 90 m").
export const JRC_RPS = [10, 20, 50, 75, 100, 200, 500];
const BANKFULL_RP = 1.5;      // years: the CEMS maps subtract the 1.5-year discharge as bankfull, so there is no depth at or below it
const nz = (x) => (x == null ? 0 : x);
const runMax = (a) => { let m = -Infinity; return a.map((x) => (m = Math.max(m, x))); };    // a curve that never falls

// Depth (m) of today's flood at return period rho, from the 90 m depths J at JRC_RPS (m). J is first made non-decreasing
// (runs for different return periods can cross). Zero at 1.5 years or less, in ln(RP) between the maps, and the 500-year
// depth beyond it.
export function jrcDepthAt(rho, J) {
  const j = runMax(J), K = JRC_RPS, n = K.length;
  if (!(rho > BANKFULL_RP)) return 0;
  if (rho <= K[0]) return (j[0] * Math.log(rho / BANKFULL_RP)) / Math.log(K[0] / BANKFULL_RP);
  if (rho >= K[n - 1]) return j[n - 1];
  for (let i = 0; i < n - 1; i++) {
    if (rho <= K[i + 1]) return j[i] + ((j[i + 1] - j[i]) * Math.log(rho / K[i])) / Math.log(K[i + 1] / K[i]);
  }
  return j[n - 1];
}

// The return period at which today's 90 m flood is read for a future view, at return period r of FLOOD_RPS. Ah: Aqueduct's
// 1980 river depths at FLOOD_RPS (m, null as 0). t: the view's Aqueduct depth at r. The return period is the one at which
// Aqueduct's 1980 curve reaches t: r itself where it already does, else the nearest point of the interval where it equals t.
export function shiftedRp(r, t, Ah) {
  const R = FLOOD_RPS, n = R.length, A = runMax(Ah.map(nz));
  if (A.every((x) => !(x > 0))) return r;                                  // Aqueduct maps no river flood here: nothing to carry
  const seg = (i) => R[i - 1] * (R[i] / R[i - 1]) ** ((t - A[i - 1]) / (A[i] - A[i - 1]));
  let L = R[n - 1], U = R[n - 1];
  if (t <= A[0]) L = R[0];
  else if (t <= A[n - 1]) { for (let i = 1; i < n; i++) if (A[i - 1] < t && t <= A[i]) { L = seg(i); break; } }
  if (t < A[0]) U = R[0];
  else if (t < A[n - 1]) { for (let i = n - 1; i >= 1; i--) if (A[i - 1] <= t && t < A[i]) { U = seg(i); break; } }
  return Math.min(Math.max(r, L), U);
}

// River depths (m) at FLOOD_RPS for one layer of one asset: J is the asset's 90 m depths at JRC_RPS (m), Ah the Aqueduct
// 1980 depths and As the layer's, both at FLOOD_RPS (null as 0, each made non-decreasing). Also the return period read
// at each, whether Aqueduct maps no river flood here (so the layer equals today's 90 m depths), and d200, the 200-year
// depth by the same rule (c085): today the mapped one, else read at the return period that 200 years shifts to.
export function jrcRiverDepths(J, Ah, As) {
  const H = runMax(Ah.map(nz)), S = runMax(As.map(nz));
  const no_change = H.every((x) => !(x > 0));
  const same = S.every((x, i) => x === H[i]);
  const rho = FLOOD_RPS.map((r, i) => (no_change || same ? r : shiftedRp(r, S[i], H)));
  const rho200 = no_change || same ? 200 : shiftedRp(200, depthAt(200, S), H);
  return { depths: rho.map((x) => jrcDepthAt(x, J)), rho, no_change, d200: jrcDepthAt(rho200, J) };
}

// ---------------------------------------------------------------- tropical cyclone wind
// Eberenz et al. (2021): v_half (m/s, 1-minute wind) is Table A2, column (c), p. 410; v_thresh 25.7 m/s.
// Countries: NA2, NI, SI, OC, WP1, WP2, WP3 and WP4 are Table A1's lists (p. 409), and a place it does not list is ROW, the paper's global fit.
// AFC's exceptions: Mayotte (YT, and the box below) is SI; in the Oceania boxes below a site with no country, or France or the United Kingdom,
// is OC. Not yet as Table A1: NA1 (c255; METHODOLOGY section 5).
const TC_REGION = [
  ["NA2", ["US", "CA"], 89.2],
  ["NI", ["AF", "AM", "AZ", "BH", "BD", "BT", "DJ", "ER", "ET", "GE", "IN", "IR", "IQ", "IL", "JO", "KZ", "KW", "KG", "LB", "MV", "MN", "MM", "NP", "OM",
    "PK", "QA", "SA", "SO", "LK", "SY", "TJ", "TM", "UG", "AE", "UZ", "YE"], 70.8],
  ["WP2", ["PH"], 188.4],
  ["WP3", ["CN"], 112.8],
  ["WP4", ["HK", "JP", "MO", "KR", "TW"], 190.5],
  ["WP1", ["VN", "TH", "MY", "ID", "KH", "LA"], 66.4],
  ["SI", ["KM", "CD", "SZ", "MG", "MW", "ML", "MU", "MZ", "ZA", "TZ", "ZW", "YT"], 52.4],
  ["OC", ["AU", "NZ", "FJ", "VU", "NC", "SB", "TO", "WS", "PF", "CK", "NU", "TV", "KI", "FM", "MH", "PW", "GU", "MP", "AS", "WF", "NF", "NR", "PG", "PN", "TK", "TL"], 64.1],
];
// Oceania (AFC's boxes, edges included): [south, north, west, east]. They overlap on purpose. They leave out Guam and the Northern Marianas.
const OC_BOXES = [[2, 12, 130, 180], [-56, 12, 141, 180], [-56, 15, 150, 180], [-56, 5, -180, -124]];
const OC_BOX_CODES = ["", "FR", "GB"];          // no country, France or the United Kingdom; a United States territory keeps its own region
const [OC_NAME, , OC_V_HALF] = TC_REGION.find(([name]) => name === "OC");
// The region of one asset: iso its country code, subregion its map subregion, place the name the map gives its square, lat and lon the point.
export function tcRegion(iso, subregion, { place, lat, lon } = {}) {
  let c = String(iso || "").toUpperCase();
  // the map draws Somaliland apart, with no country code: it counts as Somalia
  if (!c && place === "Somaliland") c = "SO";
  // Mayotte also where the country is France or there is none (AFC's box, edges included: the only French land in it)
  if ((!c || c === "FR") && lat >= -14 && lat <= -12 && lon >= 44 && lon <= 46) c = "YT";
  // the Oceania boxes; a point with either coordinate missing is in none of them (null reads as 0 in a comparison)
  if (OC_BOX_CODES.includes(c) && lat != null && lon != null && OC_BOXES.some(([s, n, w, e]) => lat >= s && lat <= n && lon >= w && lon <= e)) {
    return { name: OC_NAME, v_half: OC_V_HALF };
  }
  for (const [name, list, vh] of TC_REGION) if (list.includes(c)) return { name, v_half: vh };
  if (/Caribbean|Central America/.test(String(subregion || "")) || ["MX", "BZ", "GT", "HN", "SV", "NI", "CR", "PA", "BS", "BM"].includes(c)) return { name: "NA1", v_half: 66.3 };
  return { name: "ROW", v_half: 110.1 };
}
export const V_THRESH = 25.7;

export function windDamageRatio(v1min, vHalf) {
  const vn = Math.max(v1min - V_THRESH, 0) / (vHalf - V_THRESH);
  const c = vn ** 3;
  return c / (1 + c);
}

// Hazus hurricane: recovery days at loss ratios 0, 2, 10, 50, 100%, times the class multiplier at the same ratios.
const LR = [0, 0.02, 0.1, 0.5, 1];
const LR_DAYS = [0, 5, 120, 360, 720];
const lerp = (x, xs, ys) => {
  if (x <= xs[0]) return ys[0];
  for (let i = 0; i < xs.length - 1; i++) if (x <= xs[i + 1]) return ys[i] + ((ys[i + 1] - ys[i]) * (x - xs[i])) / (xs[i + 1] - xs[i]);
  return ys[ys.length - 1];
};
export function damageDowntimeDays(lossRatio, cls) {
  return lerp(lossRatio, LR, LR_DAYS) * lerp(lossRatio, LR, cls.wind);
}

// winds10: STORM 10-minute wind speeds (m/s) at STORM_RPS (null = outside the cyclone basins). The most frequent
// events are tied off to no damage at a 1-in-2-year chance.
export function windImpact(winds10, { cls, vHalf, stormsPerYear = 0, closureDays = 2 }) {
  const ok = winds10 && winds10.some((w) => w > 0);
  const daysAffected = (stormsPerYear || 0) * closureDays;
  if (!ok) return { ead: 0, downtime_days: 0, days_affected: daysAffected, w100: null, dr100: 0, dr200: 0 };
  const pts = STORM_RPS.map((rp, i) => {
    const v = (winds10[i] || 0) / 0.88;
    const dr = windDamageRatio(v, vHalf);
    return { p: 1 / rp, dr, dt: damageDowntimeDays(dr, cls) };
  });
  const ead = integrate([{ p: 0.5, v: 0 }, ...pts.map((x) => ({ p: x.p, v: x.dr }))]);
  const dt = integrate([{ p: 0.5, v: 0 }, ...pts.map((x) => ({ p: x.p, v: x.dt }))]);
  const i100 = STORM_RPS.indexOf(100), i200 = STORM_RPS.indexOf(200);
  return { ead, downtime_days: dt, days_affected: daysAffected, w100: winds10[i100] || 0, dr100: pts[i100].dr,
    dr200: Math.max(pts[i100].dr, pts[i200].dr) };   // never less than at 100 years, where a wind falls or is missing at 200 (c085)
}

// ---------------------------------------------------------------- heat and work capacity
const P50 = { light: 35.6, moderate: 33.6, heavy: 30.6 };
export function workLoss(wbgt, intensity) {
  const loss = 1 - 1 / (1 + (wbgt / P50[intensity]) ** 6.33);
  return Math.min(0.9, Math.max(0, loss));
}
// Australian Bureau of Meteorology simplified WBGT from air temperature and relative humidity.
export function wbgt(t, rh) {
  const e = (rh / 100) * 6.105 * Math.exp((17.27 * t) / (237.7 + t));
  return 0.567 * t + 0.393 * e + 3.94;
}
const PEAK = 0.5;              // share of a hot day's working hours near the afternoon peak (assumption)
const WORK_DAYS = 250;

// c: hd30, hd35, hd40 (days above 30/35/40 C) and hi35, hi39 (heat index days). Two chains, dry heat (afternoon RH
// 30%) and humid heat (from heat index days); the larger counts, since they describe the same hot days.
export function heatImpact(c, cls) {
  const hd30 = c.hd30 ?? null, hd35 = c.hd35 ?? null, hd40 = c.hd40 ?? null;
  const out = { hd30, hd35, hd40, hi35: c.hi35 ?? null, hi39: c.hi39 ?? null, tr: c.tr ?? null, lost_days: null, hours_lost_pct: null };
  if (!cls.heat || hd35 == null) return out;
  const { intensity, conditioned } = cls.heat;
  const bins = [];
  if (hd30 != null) bins.push([Math.max(0, hd30 - hd35), 32.5]);
  bins.push([Math.max(0, hd35 - (hd40 ?? 0)), 37.5]);
  if (hd40 != null) bins.push([Math.max(0, hd40), 42.5]);
  const dry = bins.reduce((s, [n, t]) => s + n * workLoss(wbgt(t, 30), intensity), 0);
  let humid = 0;
  if (c.hi35 != null) {
    const hi39 = c.hi39 ?? 0;
    humid = Math.max(0, c.hi35 - hi39) * workLoss(29.5, intensity) + hi39 * workLoss(31.5, intensity);
  }
  const lost = Math.max(dry, humid) * PEAK * (1 - conditioned);
  out.lost_days = lost;
  out.hours_lost_pct = (100 * lost) / WORK_DAYS;
  out.basis = humid > dry ? "humid heat" : "dry heat";
  return out;
}

// ---------------------------------------------------------------- wildfire
export const FIRE_LOSS = 0.11;         // loss given fire at the asset: an AFC screening assumption (METHODOLOGY section 5)
export function fireImpact(bp, cls, evacuationDays = 5) {
  if (!(bp > 0)) return { ead: 0, downtime_days: 0, days_affected: 0, bp: bp || 0 };
  return { ead: bp * FIRE_LOSS, downtime_days: bp * damageDowntimeDays(FIRE_LOSS, cls), days_affected: bp * evacuationDays, bp };
}

// ---------------------------------------------------------------- value at risk
// points: { [year]: annual loss } (e.g. 2026, 2030, 2050, 2090); linear between them, flat after the last.
// rate: a flat rate (0 gives the undiscounted sum) or a schedule [[last year of the band, forward rate], ...] such as
// VAR.discount. With a schedule the factor is cumulative: DF(0) = 1 and DF(t) = DF(t - 1) / (1 + r(t)), where r(t) is
// the rate of the first band whose last year is t or later, and the last rate holds beyond the last band.
export function presentValue(points, toYear, { startYear = 2026, rate = VAR.discount } = {}) {
  const ys = Object.keys(points).map(Number).sort((a, b) => a - b);
  const at = (y) => {
    if (y <= ys[0]) return points[ys[0]];
    for (let i = 0; i < ys.length - 1; i++) {
      if (y <= ys[i + 1]) return points[ys[i]] + ((points[ys[i + 1]] - points[ys[i]]) * (y - ys[i])) / (ys[i + 1] - ys[i]);
    }
    return points[ys[ys.length - 1]];
  };
  const rateAt = (t) => (typeof rate === "number" ? rate : (rate.find(([last]) => t <= last) || rate[rate.length - 1])[1]);
  let pv = 0, df = 1;
  for (let y = startYear; y <= toYear; y++) {
    if (y > startYear) df /= 1 + rateAt(y - startYear);
    pv += at(y) * df;
  }
  return pv;
}
