// c018: a value borrowed from another scenario or year says so. Spec: Climate/specs/c018 (Test plan 1 to 4). Its own file
// (c096), with its own imports and no stored pin of a whole output (c115).
import { METHOD } from "../../src/screen.js";
import { scoreLocation, wildfireRaised, HAZARD_IDS } from "../../src/hazards.js";
import { hazardPdfModel } from "../../src/report.js";
import { Reader, GRIDS } from "../../src/grids.js";
import { FLOOD_RPS, STORM_RPS } from "../../src/impacts.js";
import { HORIZONS, HORIZON } from "../../src/config.js";
import { BELOW_TODAY_NOTE } from "../../src/river.js";
import { ok, eq, sample } from "./check.mjs";

const { env, run, res, A } = await sample();

// The flag texts, by the spec's codes.
const TEXT = {
  A: "Flood maps: no low-emissions run, RCP4.5 shown",
  B: "SSP: flood maps from the matching RCP",
  C: "Flood maps: 2080 shown for 2100",
  D: "RCP: local sea level from the matching SSP",
  E: "RCP: fire weather from the matching SSP (no open CMIP5 fire weather)",
  F: "RCP: SPEI-12 in the warmer-and-drier rule from the matching SSP",
  G: "Wildfire: no fire weather data here, so damage uses today's burn chance",
  H: "RCP: cyclone damage scales STORM's one future run (SSP5-8.5, 2015-2050) by the matching SSP's warming, up to that run's own change",
  I: "RCP: days above 30 C, heat index days, tropical nights from the matching SSP (no open CMIP5 data)",
  J: "RCP: SPEI-12 from the matching SSP (no open CMIP5 SPEI); dry spells are CMIP5",
  K: "SSP: cyclone damage scales STORM's one future run (SSP5-8.5, 2015-2050) by warming, up to that run's own change",
};
const texts = (codes) => [...codes].map((c) => TEXT[c]);

// The spec's inventory, written out as its own table (it does not ask viewOf). The nine columns: Today; SSP1-2.6 2030 and 2050;
// SSP1-2.6 2100; SSP2-4.5 and SSP5-8.5 2030 and 2050; the same 2100; RCP2.6 2030 and 2050; RCP2.6 2100; RCP4.5 and RCP8.5 2030
// and 2050; the same 2100.
const COLUMN = {
  today: 0, ssp126_2030: 1, ssp126_2050: 1, ssp126_2100: 2,
  ssp245_2030: 3, ssp245_2050: 3, ssp245_2100: 4, ssp585_2030: 3, ssp585_2050: 3, ssp585_2100: 4,
  rcp26_2030: 5, rcp26_2050: 5, rcp26_2100: 6,
  rcp45_2030: 7, rcp45_2050: 7, rcp45_2100: 8, rcp85_2030: 7, rcp85_2050: 7, rcp85_2100: 8,
};
const NONE = ["", "", "", "", "", "", "", "", ""];
const FLOOD = ["", "A", "AC", "B", "BC", "A", "AC", "", "C"];
const TABLE = {
  river_flood: FLOOD,
  coastal_flood: FLOOD,
  sea_level_rise: ["", "A", "AC", "B", "BC", "AD", "ACD", "D", "CD"],
  "wildfire, fire weather": ["", "", "", "", "", "E", "E", "E", "E"],
  "wildfire, none": ["", "G", "G", "G", "G", "G", "G", "G", "G"],          // F is conditional: the made cells below
  "tropical_cyclone, STORM winds": ["", "K", "K", "K", "K", "H", "H", "H", "H"],
  "tropical_cyclone, none": NONE,
  extreme_heat: ["", "", "", "", "", "I", "I", "I", "I"],
  drought: ["", "", "", "", "", "J", "J", "J", "J"],
  temperature_rise: NONE,
  precipitation_change: NONE,
};
const YEAR_IDS = ["2030", "2050", "2100"];

// ---- test 1: the 12 sample assets, 9 hazards and 19 views equal the table, so nothing borrowed is unflagged and nothing else is flagged
{
  eq(HORIZONS.map((h) => h.id), Object.keys(COLUMN), "the table has a column for each of the 19 views");
  const reader = new Reader(env), wrong = [], seen = new Set(), storm = [], noFire = [];
  let nulls = 0;
  for (const a of res.full.assets) {
    const cell = await reader.point("clim", a.location.latitude, a.location.longitude);
    const fire = ["126", "245", "585"].every((s) => YEAR_IDS.every((y) => cell[`fwi_${s}_${y}`] != null));
    const winds = STORM_RPS.some((rp) => cell[`storm_${rp}_hist`] > 0) && STORM_RPS.some((rp) => cell[`storm_${rp}_fut`] != null);
    if (winds) storm.push(a.ref);
    if (!fire) noFire.push(a.ref);
    for (const hazard of HAZARD_IDS) {
      const row = hazard === "wildfire" ? `wildfire, ${fire ? "fire weather" : "none"}` : hazard === "tropical_cyclone" ? `tropical_cyclone, ${winds ? "STORM winds" : "none"}` : hazard;
      for (const h of HORIZONS) {
        const s = a.scores[hazard][h.id];
        if (!s) nulls++;
        const want = s ? texts(TABLE[row][COLUMN[h.id]]) : [];
        const got = (s?.notes ?? []).filter((n) => !n.startsWith("River flood:") && n !== BELOW_TODAY_NOTE && !n.includes(": scored lower than under "));   // neither the river map's own note, the note on a view below Today (c039) nor the scenario order note (c041) is a borrowing
        for (const n of got) seen.add(Object.keys(TEXT).find((k) => TEXT[k] === n) ?? n);
        if (JSON.stringify(got) !== JSON.stringify(want)) wrong.push(`${a.ref} ${hazard} ${h.id}: ${JSON.stringify(got)} vs ${JSON.stringify(want)}`);
      }
    }
  }
  eq(wrong.slice(0, 5), [], `every score's flags are the inventory's, in order (${wrong.length} differ)`);
  eq(nulls, 12 * 4, "the only views with no score are Today's four chronic hazards");
  eq([...seen].sort().join(""), "ABCDEHIJK", "the samples show every code but F and G");
  eq([storm.sort(), noFire], [["P03", "P04", "P05", "P06", "P07", "P08", "P10", "P11", "P12"], []], "nine samples have STORM winds; all twelve have fire weather data");
  for (const ref of ["P10", "P03"]) {
    const tc = A[ref].scores.tropical_cyclone;
    eq(["ssp126_2050", "ssp585_2050", "rcp26_2050", "today"].map((v) => tc[v].notes ?? []), [[TEXT.K], [TEXT.K], [TEXT.H], []], `${ref} cyclones: the SSP flag, the RCP flag, none today`);
  }
}

// ---- test 2: cells the samples do not reach, made from P03's cell and given to scoreLocation
{
  const reader = new Reader(env);
  const base = await reader.point("clim", A.P03.location.latitude, A.P03.location.longitude);
  const ctx = run.assets.find((a) => a.ref === "P03").ctx;
  const dry = () => Object.fromEntries(GRIDS.flood.layers.map((n) => [n, FLOOD_RPS.map(() => 0)]));
  // bf and yrs set today's wildfire band (bf 0.01 is band 3); warm and spei are the changes in every future view; fwi null is no
  // fire weather data; tc34 sets the cyclone score (0 gives 1, 0.2 gives 3); wind and fut are STORM's present and future winds.
  const cellWith = ({ bf = 0.01, yrs = 5, warm = 1.2, spei = -0.4, fwi = null, tc34 = 0, wind = 30, fut = 33 } = {}) => {
    const c = { ...base, fire_bf: bf, fire_yrs: yrs, tc34, tc64: 0, tc96: 0, tcmax: 0, spei_hist: 0 };
    for (const y of YEAR_IDS) {
      for (const s of ["126", "245", "585"]) { c[`tas_d_${s}_${y}`] = warm; c[`spei_${s}_${y}`] = spei; c[`fwi_${s}_${y}`] = fwi; }
      for (const r of ["26", "45", "85"]) c[`tas_d_r${r}_${y}`] = warm;
    }
    for (const rp of STORM_RPS) { c[`storm_${rp}_hist`] = wind; c[`storm_${rp}_fut`] = fut; }
    return c;
  };
  const score = (c) => scoreLocation(c, { r: dry(), c: dry() }, {}, {}, ctx);
  const notes = (s, hazard, view) => s[hazard][view]?.notes ?? [];
  const family = (f) => HORIZONS.filter((h) => h.family === f).map((h) => h.id);
  const all = (s, hazard, views, want) => views.every((v) => JSON.stringify(notes(s, hazard, v)) === JSON.stringify(want));
  const wildfire = (c) => {
    const s = score(c);
    return { today: s.wildfire.today.score, rcp: s.wildfire.rcp45_2050.score, rcpNotes: notes(s, "wildfire", "rcp45_2050"), sspNotes: notes(s, "wildfire", "ssp245_2050"), raised: wildfireRaised(c, HORIZON.rcp45_2050) };
  };
  const G = [TEXT.G], GF = [TEXT.G, TEXT.F];

  const first = cellWith();
  eq(wildfire(first), { today: 3, rcp: 4, rcpNotes: GF, sspNotes: G, raised: 2 }, "no fire weather, band 3, 1.2 C warmer, SPEI-12 down 0.40: RCP4.5 has G and F and is raised, SSP2-4.5 has G only");
  const s1 = score(first);
  ok(all(s1, "wildfire", family("rcp"), GF) && all(s1, "wildfire", family("ssp"), G) && all(s1, "wildfire", ["today"], []), "that cell: G and F in all nine RCP views, G in all nine SSP views, none today");
  eq(wildfire(cellWith({ spei: -0.1 })), { today: 3, rcp: 3, rcpNotes: GF, sspNotes: G, raised: 0 }, "SPEI-12 down 0.10: RCP4.5 still has G and F, and the band is not raised");
  eq(wildfire(cellWith({ warm: 0.9 })).rcpNotes, G, "0.9 C warmer: RCP4.5 has G only");
  eq(wildfire(cellWith({ warm: 1.0 })).rcpNotes, GF, "exactly 1.0 C warmer: RCP4.5 has G and F");
  const one = wildfire(cellWith({ bf: 0, yrs: 0 })), five = wildfire(cellWith({ bf: 0.05 }));
  eq([one.today, one.rcpNotes, five.today, five.rcpNotes], [1, G, 5, G], "today's band 1 or 5: RCP4.5 has G only");
  const withFire = wildfire(cellWith({ fwi: 1.2 }));
  eq([withFire.rcpNotes, withFire.sspNotes], [[TEXT.E], []], "fire weather present: E only under RCP4.5, none under SSP2-4.5");

  for (const [tc34, want] of [[0, 1], [0.2, 3]]) {
    const s = score(cellWith({ tc34 }));
    eq([s.tropical_cyclone.today.score, family("ssp").length, family("rcp").length], [want, 9, 9], `cyclone cell: score ${want}, nine views a family`);
    ok(all(s, "tropical_cyclone", family("ssp"), [TEXT.K]) && all(s, "tropical_cyclone", family("rcp"), [TEXT.H]) && all(s, "tropical_cyclone", ["today"], []), `STORM winds at score ${want}: K in every SSP view, H in every RCP view, none today`);
  }
  for (const [c, what] of [[cellWith({ wind: 0, fut: 0 }), "no STORM winds"], [cellWith({ fut: null }), "STORM winds with no future run"]]) {
    ok(all(score(c), "tropical_cyclone", HORIZONS.map((h) => h.id), []), `${what}: neither H nor K in any view`);
  }
}

// ---- test 3: no sharing. Sea level rise has its own array, and the coastal flood score never gains D.
{
  let shared = 0, leaked = 0, checked = 0;
  for (const a of run.assets) for (const h of HORIZONS) {
    const sea = a.scores.sea_level_rise[h.id]?.notes, coast = a.scores.coastal_flood[h.id]?.notes;
    if ((coast ?? []).includes(TEXT.D)) leaked++;
    if (!sea) continue;
    checked++;
    if (sea === coast) shared++;
  }
  eq([checked, shared, leaked], [12 * 18, 0, 0], "sea level rise's notes are its own array in every future view, and coastal flooding has no D");
}

// ---- test 4: the method text
{
  const t = METHOD.scenarios;
  eq(t.split("the card flags these").length - 1, 1, "METHOD.scenarios says \"the card flags these\" once");
  eq(["fire weather", "2 degree grid", "0.85 C", "for the world as a whole", "2015-2050", "up to that run's own change", "van Vuuren et al. 2026"].filter((w) => !t.includes(w)), [], "METHOD.scenarios names the stand-ins and the two temperature facts");
  const tc = A.P10.scores.tropical_cyclone;
  eq([tc.ssp585_2100.notes, tc.rcp85_2100.notes], [[TEXT.K], [TEXT.H]], "P10 at 2100: K under SSP5-8.5, H under RCP8.5");
  ok([...tc.ssp585_2100.notes, ...tc.rcp85_2100.notes].every((n) => n.endsWith("up to that run's own change")), "both cyclone flags say where the scaling stops");
  ok(hazardPdfModel(res.full, A.P02, "coastal_flood").method.scenarios.includes("All of these are stand-ins: this PDF stars them; see Flags."), "the hazard PDF's copy of the text points to its own stars and Flags");
}
