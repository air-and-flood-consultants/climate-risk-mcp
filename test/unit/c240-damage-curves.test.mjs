// c240: docs/damage-curves.json lists every curve and constant that src/impacts.js uses to turn a hazard value into damage,
// downtime or working days lost. The code is the master. A reader below computes each formula from the file alone, and the file
// and the engine are held equal both ways: by results, by completeness, and by changing each number to see that something fails.
// The averaging over return periods (integrate) is not in the file, so the reader borrows the engine's.
import { readFileSync } from "node:fs";
import { assetClass, CLASS_LIST, floodDamageRatio, floodDowntimeDays, jrcRegion, tcRegion, windDamageRatio, damageDowntimeDays,
  windImpact, workLoss, wbgt, heatImpact, fireImpact, integrate, STORM_RPS } from "../../src/impacts.js";
import { GRIDS } from "../../src/grids.js";
import { ok, eq } from "./check.mjs";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const text = read("docs/damage-curves.json");
const FILE = JSON.parse(text);

const USES = ["res", "com", "ind"];
const JRC_REGIONS = ["EU", "NA", "CS", "AS", "AF", "OC", "GL"];
const HAZARDS = ["flood", "wind", "heat", "wildfire"];
const LETTERS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
const CODES = LETTERS.flatMap((a) => LETTERS.map((b) => a + b));
const SUB = Object.fromEntries(CODES.map((c) => [c, GRIDS.clim.countries.find((x) => x[0] === c)?.[3]]));   // as the engine passes it
const CLS = Object.fromEntries(CLASS_LIST.map(({ key, label }) => [key, assetClass(label)]));
const KEYS = Object.keys(CLS);
// the engine's half-damage speed for each region name, over every code
const VH = Object.fromEntries(CODES.map((c) => tcRegion(c, SUB[c])).map((r) => [r.name, r.v_half]));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---------------------------------------------------------------- the reader: the formulas, from the file alone
const lerp = (x, xs, ys) => {
  if (x <= xs[0]) return ys[0];
  for (let i = 0; i < xs.length - 1; i++) if (x <= xs[i + 1]) return ys[i] + ((ys[i + 1] - ys[i]) * (x - xs[i])) / (xs[i + 1] - xs[i]);
  return ys[ys.length - 1];
};

function reader(F) {
  const rows = new Map(F.rows.map((r) => [r.id, r]));
  const v = (id) => rows.get(id).values;

  const curve = (use, region) => {
    const row = rows.get(`flood-damage-${use}-${region}`) || rows.get(`flood-damage-${use}-GL`);
    if (row) return row.values.share;
    const all = F.rows.filter((r) => r.id.startsWith(`flood-damage-${use}-`)).map((r) => r.values.share);   // homes: the mean
    return all[0].map((_, i) => all.reduce((s, p) => s + p[i], 0) / all.length);
  };
  const floodDamage = (depth, use, region) => {
    const rule = v("flood-damage-rule");
    return depth > 0 ? rule.damageable_share * lerp(depth, rule.depth_m, curve(use, region)) : 0;
  };
  const floodDowntime = (depth, key, dr) => {
    if (!(depth > 0)) return 0;
    const r = v("flood-downtime-rule"), m = v(`flood-months-${key}`).months;
    let months = m[depth < r.band_edges_m[0] ? 0 : depth < r.band_edges_m[1] ? 1 : 2];
    if (depth >= r.total_loss_depth_m || dr >= r.total_loss_ratio) months = Math.max(months, m[3]);
    return Math.min(r.cap_months, months) * r.days_per_month * Math.min(1, depth / r.ramp_depth_m);
  };
  const region = (continent, subregion) => {
    const r = v("flood-region-rule");
    for (const [name, list] of Object.entries(r.subregions_first)) if (list.some((x) => String(subregion || "").includes(x))) return name;
    return Object.keys(r.continents).find((name) => r.continents[name] === continent) || r.otherwise;
  };

  const tc = (iso, subregion, { place, lat, lon } = {}) => {
    const r = v("wind-region-rule"), box = r.mayotte_box;
    let c = String(iso || "").toUpperCase();
    if (!c && place === r.somaliland_place) c = r.somaliland_code;
    if (r.mayotte_box_codes.includes(c || null) && lat >= box.latitude[0] && lat <= box.latitude[1]
      && lon >= box.longitude[0] && lon <= box.longitude[1]) c = r.mayotte_code;
    const within = ({ latitude, longitude }) => lat >= latitude[0] && lat <= latitude[1] && lon >= longitude[0] && lon <= longitude[1];
    if (r.oceania_box_codes.includes(c || null) && lat != null && lon != null && r.oceania_boxes.some(within)) return "OC";
    const listed = F.rows.find((x) => x.id.startsWith("wind-damage-") && x.id !== "wind-damage-NA1" && Array.isArray(x.countries) && x.countries.includes(c));
    if (listed) return listed.id.slice("wind-damage-".length);
    if (r.na1_subregions.some((x) => String(subregion || "").includes(x)) || r.na1_codes.includes(c)) return "NA1";
    return r.otherwise;
  };
  const windDamage = (v1min, name) => {
    const r = v("wind-damage-rule"), half = v(`wind-damage-${name}`).v_half_m_s;
    const c = (Math.max(v1min - r.v_threshold_m_s, 0) / (half - r.v_threshold_m_s)) ** r.exponent;
    return c / (1 + c);
  };
  const downtime = (loss, key) => {
    const d = v("wind-downtime-days");
    return lerp(loss, d.loss_ratio, d.days) * lerp(loss, d.loss_ratio, v(`wind-multiplier-${key}`).multiplier);
  };
  const wind = (winds10, key, name) => {
    const r = v("wind-damage-rule");
    const pts = STORM_RPS.map((rp, i) => {
      const dr = windDamage(winds10[i] / r.ten_to_one_minute_factor, name);
      return { p: 1 / rp, dr, dt: downtime(dr, key) };
    });
    const none = { p: r.no_damage_annual_chance, v: 0 };
    return { ead: integrate([none, ...pts.map((x) => ({ p: x.p, v: x.dr }))]), downtime_days: integrate([none, ...pts.map((x) => ({ p: x.p, v: x.dt }))]) };
  };

  const loss = (w, intensity) => {
    const r = v("heat-work-rule");
    return Math.min(r.loss_cap, Math.max(0, 1 - 1 / (1 + (w / v(`heat-p50-${intensity}`).p50_wbgt_c) ** r.exponent)));
  };
  const globe = (t, rh) => {
    const p = v("heat-vapour-pressure"), k = v("heat-wbgt");
    const e = (rh / 100) * p.base_hpa * Math.exp((p.a * t) / (p.b_c + t));
    return k.temperature_coefficient * t + k.vapour_pressure_coefficient * e + k.constant;
  };
  const heat = (c, key) => {
    const s = v(`heat-setting-${key}`), d = v("heat-days-rule");
    if (s.intensity === null) return { lost_days: null, hours_lost_pct: null };
    const bins = [c.hd30 - c.hd35, c.hd35 - c.hd40, c.hd40];
    const dry = bins.reduce((sum, n, i) => sum + Math.max(0, n) * loss(globe(d.day_temperature_c[i], d.relative_humidity_pct), s.intensity), 0);
    const humid = Math.max(0, c.hi35 - c.hi39) * loss(d.humid_wbgt_c[0], s.intensity) + c.hi39 * loss(d.humid_wbgt_c[1], s.intensity);
    const lost = Math.max(dry, humid) * d.share_of_day * (1 - s.conditioned_share);
    return { lost_days: lost, hours_lost_pct: (100 * lost) / d.working_days };
  };
  const fire = (bp, key) => {
    const share = v("wildfire-loss").loss_given_fire;
    return { ead: bp * share, downtime_days: bp * downtime(share, key) };
  };

  return { rows, v, floodDamage, floodDowntime, region, tc, windDamage, downtime, wind, loss, globe, heat, fire };
}

// ---------------------------------------------------------------- 1. file to code, by results
const depths = Array.from({ length: 141 }, (_, i) => (i * 5) / 100);         // whole numbers over 100: the band edges are met exactly
const range = (from, to, step) => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);
const losses = Array.from({ length: 201 }, (_, i) => i / 200);
const WINDS = [[30, 35, 42, 48, 54, 60, 66], [20, 25, 30, 35, 40, 45, 50], [10, 12, 14, 16, 18, 20, 22]];   // the last is all below the threshold
const HEAT_CASES = [{ hd30: 120, hd35: 60, hd40: 20, hi35: 5, hi39: 1 }, { hd30: 10, hd35: 2, hd40: 0, hi35: 150, hi39: 50 }];   // dry, humid

// The first case of each comparison that differs, for the hazards asked for.
function byResults(F, hazards) {
  const R = reader(F), out = [];
  const compare = (what, cases, engine, file) => {
    for (const c of cases) {
      const a = engine(...c), b = file(...c);
      if (!(a === null || b === null ? a === b : Math.abs(a - b) <= 1e-9)) { out.push(`${what} ${JSON.stringify(c)}: engine ${a}, file ${b}`); return; }
    }
  };
  const on = (h) => hazards.includes(h);
  if (on("flood")) {
    compare("floodDamageRatio", USES.flatMap((u) => JRC_REGIONS.flatMap((g) => depths.map((d) => [d, u, g]))), floodDamageRatio, R.floodDamage);
    compare("floodDowntimeDays", KEYS.flatMap((k) => depths.flatMap((d) => [0, 0.3, 0.4999, 0.5, 0.9].map((dr) => [d, k, dr]))),
      (d, k, dr) => floodDowntimeDays(d, CLS[k], dr), R.floodDowntime);
  }
  if (on("wind")) {
    compare("windDamageRatio", Object.keys(VH).flatMap((n) => range(20, 120, 1).map((w) => [w, n])), (w, n) => windDamageRatio(w, VH[n]), R.windDamage);
    const sets = WINDS.flatMap((w) => Object.keys(VH).flatMap((n) => KEYS.map((k) => [w, k, n])));
    for (const field of ["ead", "downtime_days"]) {
      compare(`windImpact ${field}`, sets, (w, k, n) => windImpact(w, { cls: CLS[k], vHalf: VH[n] })[field], (w, k, n) => R.wind(w, k, n)[field]);
    }
  }
  if (on("wind") || on("wildfire")) {
    compare("damageDowntimeDays", KEYS.flatMap((k) => losses.map((x) => [x, k])), (x, k) => damageDowntimeDays(x, CLS[k]), R.downtime);
  }
  if (on("heat")) {
    compare("workLoss", ["light", "moderate", "heavy"].flatMap((i) => range(15, 60, 0.5).map((w) => [w, i])), workLoss, R.loss);
    compare("wbgt", range(10, 50, 0.5).flatMap((t) => range(10, 100, 5).map((rh) => [t, rh])), wbgt, R.globe);
    for (const field of ["lost_days", "hours_lost_pct"]) {
      compare(`heatImpact ${field}`, HEAT_CASES.flatMap((c) => KEYS.map((k) => [c, k])), (c, k) => heatImpact(c, CLS[k])[field], (c, k) => R.heat(c, k)[field]);
    }
  }
  if (on("wildfire")) {
    for (const field of ["ead", "downtime_days"]) compare(`fireImpact ${field}`, KEYS.map((k) => [0.013, k]), (bp, k) => fireImpact(bp, CLS[k])[field], (bp, k) => R.fire(bp, k)[field]);
  }
  return out;
}

// ---------------------------------------------------------------- 2. code to file, by completeness
const COUNTS = { NA1: 48, NA2: 2, NI: 36, OC: 26, SI: 11, WP1: 6, WP2: 1, WP3: 1, WP4: 5, ROW: 0 };
const windRows = (F) => F.rows.filter((r) => r.id.startsWith("wind-damage-") && r.id !== "wind-damage-rule");
const nameOf = (row) => row.id.slice("wind-damage-".length);

function byCompleteness(F, hazards) {
  const R = reader(F), out = [];
  const need = (cond, msg) => { if (!cond) out.push(msg); };
  // classes: the constants themselves, since the 24-month cap hides the longer months from any result
  need(same(Object.keys(F.asset_classes).sort(), [...KEYS].sort()), "the file's classes are not the code's");
  for (const { key, label, occ, hazus, recapture } of CLASS_LIST) {
    const c = CLS[key], a = F.asset_classes[key] || {};
    need(c.key === key, `assetClass("${label}") is ${c.key}`);
    need(same([label, occ, hazus], [a.label, a.flood_curve, a.hazus_class]), `${key}: label, flood curve or Hazus class`);
    need(same(c.months, R.v(`flood-months-${key}`).months), `${key}: restoration months`);
    need(same(c.wind, R.v(`wind-multiplier-${key}`).multiplier), `${key}: wind multipliers`);
    need(recapture === R.v(`recapture-${key}`).share_made_up_later && c.recapture === recapture, `${key}: recapture`);
    const s = R.v(`heat-setting-${key}`);
    need(same(c.heat ? [c.heat.intensity, c.heat.conditioned] : [null, null], [s.intensity, s.conditioned_share]), `${key}: heat setting`);
  }
  for (const type of ["", "zzz"]) {
    const c = assetClass(type), o = CLS.office;
    need(same([c.months, c.wind, c.recapture, c.heat, c.occ, c.hazus], [o.months, o.wind, o.recapture, o.heat, o.occ, o.hazus]),
      `assetClass("${type}") does not take the office constants`);
  }
  if (hazards.includes("wind")) {
    const lists = windRows(F).filter((r) => Array.isArray(r.countries));
    const all = lists.flatMap((r) => r.countries);
    need(new Set(all).size === all.length, "a code is in two rows");
    for (const code of CODES) {
      const got = tcRegion(code, SUB[code]), want = lists.find((r) => r.countries.includes(code));
      const name = want ? nameOf(want) : "ROW";
      need(got.name === name && got.v_half === R.v(`wind-damage-${name}`).v_half_m_s, `${code}: the engine gives ${got.name} ${got.v_half}, the file ${name}`);
    }
    for (const row of windRows(F)) {
      const name = nameOf(row), listed = Array.isArray(row.countries) ? row.countries : null;
      need(row.source_countries.length === COUNTS[name], `${name}: ${row.source_countries.length} source countries, Table A1 prints ${COUNTS[name]}`);
      const added = listed ? listed.filter((c) => !row.source_countries.includes(c)) : [];
      const left = row.source_countries.filter((c) => !listed?.includes(c)).map((c) => [c, tcRegion(c, SUB[c]).name]);
      need(same([...row.added].sort(), added.sort()), `${name}: added is not countries less source_countries`);
      need(same(Object.entries(row.left_out).sort(), left.sort()), `${name}: left_out is not source_countries less countries`);
    }
    // the rules, the reader against the engine
    const both = (args, what) => need(tcRegion(...args).name === R.tc(...args), `${what}: the engine ${tcRegion(...args).name}, the file ${R.tc(...args)}`);
    for (const code of CODES) both([code, undefined], `${code} with no subregion`);
    for (const s of ["Caribbean", "Central America"]) both(["XX", s], `an unknown code in ${s}`);
    both([null, "Eastern Africa", { place: "Somaliland" }], "a Somaliland square with no code");
    both(["KE", "Eastern Africa", { place: "Somaliland" }], "KE on a Somaliland square");
    const points = [...[-14.01, -14, -13.99, -12.01, -12, -11.99].map((lat) => [lat, 45]), ...[43.99, 44, 44.01, 45.99, 46, 46.01].map((lon) => [-13, lon])];
    for (const code of ["FR", null]) for (const [lat, lon] of points) both([code, undefined, { lat, lon }], `${code} at ${lat}, ${lon}`);
    both(["US", undefined, { lat: -13, lon: 45 }], "US inside Mayotte's box");
    // the Oceania boxes (c292): each of the 16 edges, on it and 0.01 degree either side, where the point outside is in no other box
    const near = (x) => [x - 0.01, x, x + 0.01];
    const edges = [[2, 135], [12, 135], [-56, 145], [12, 145], [-56, 160], [15, 160], [-56, -150], [5, -150]]     // south and north edges
      .flatMap(([lat, lon]) => near(lat).map((y) => [y, lon]))
      .concat([[7, 130], [7, 180], [-30, 141], [-30, 180], [13.5, 150], [13.5, 180], [-30, -180], [-30, -124]]       // west and east edges
        .flatMap(([lat, lon]) => near(lon).map((x) => [lat, x])));
    for (const code of ["", "FR", "GB", "US", "ID"]) for (const [lat, lon] of edges) both([code, undefined, { lat, lon }], `${code || "no code"} at ${lat}, ${lon}`);
  }
  if (hazards.includes("flood")) {
    const places = ["Africa", "Antarctica", "Asia", "Europe", "North America", "Oceania", "South America", "Atlantis"].map((c) => [c, undefined])
      .concat([["North America", "Central America"], ["North America", "Caribbean"]]);
    for (const p of places) need(jrcRegion(...p) === R.region(...p), `jrcRegion ${p.join(", ")}: the engine ${jrcRegion(...p)}, the file ${R.region(...p)}`);
  }
  return out;
}

eq(byResults(FILE, HAZARDS), [], "c240: the engine gives what the file's curves give");
eq(byCompleteness(FILE, HAZARDS).slice(0, 10), [], "c240: every class, region and rule of the engine is in the file");

// ---------------------------------------------------------------- words and lists held together (part of 4)
function wordsAndLists(F) {
  const out = [], half = (name) => F.rows.find((r) => r.id === `wind-damage-${name}`).values.v_half_m_s;
  for (const row of windRows(F)) {
    const want = [...new Set(Object.values(row.left_out))].map((region) => JSON.stringify([row.values.v_half_m_s, half(region)])).sort();
    const got = row.changes.map((c) => JSON.stringify([c.source_value, c.engine_value])).sort();
    if (!same(got, want)) out.push(`${row.id}: changes ${got} for left_out ${want}`);
    if ((row.added.length || Object.keys(row.left_out).length) && row.afc_change === "None") out.push(`${row.id}: afc_change is None`);
  }
  return out;
}

// ---------------------------------------------------------------- the classes each row names (part of 4)
// A curve is named for the classes on that flood curve, a work capacity row for those at that intensity, a per-class row for its
// own class and every other row for "any". 2 holds the flood curve and intensity of each class to the code.
function classLists(F) {
  const keys = Object.keys(F.asset_classes), setting = (key) => F.rows.find((r) => r.id === `heat-setting-${key}`).values;
  const expected = (id) => {
    const curve = id.match(/^flood-damage-(res|com|ind)-/), p50 = id.match(/^heat-p50-(.+)$/);
    const own = id.match(/^(?:flood-months|recapture|wind-multiplier|heat-setting)-(.+)$/);
    if (curve) return keys.filter((k) => F.asset_classes[k].flood_curve === curve[1]).sort();
    if (p50) return keys.filter((k) => setting(k).intensity === p50[1]).sort();
    return own ? [own[1]] : "any";
  };
  const named = (row) => (Array.isArray(row.asset_class) ? [...row.asset_class].sort() : row.asset_class);
  return F.rows.filter((r) => !same(named(r), expected(r.id))).map((r) => r.id);
}

// ---------------------------------------------------------------- 3. no number in the file is unheld
{
  const paths = (x, at) => (typeof x === "number" ? [at] : x && typeof x === "object" ? Object.entries(x).flatMap(([k, y]) => paths(y, [...at, k])) : []);
  const fails = (F, hazards) => byResults(F, hazards).length > 0 || byCompleteness(F, hazards).length > 0;
  const changed = (id, edit) => {
    const F = JSON.parse(text), row = F.rows.find((r) => r.id === id);
    edit(row);
    return [F, row.hazard];
  };
  const unheld = [];
  let tried = 0;
  for (const row of FILE.rows) {
    for (const path of paths(row.values, [])) {
      if (row.id.startsWith("flood-damage-") && row.id !== "flood-damage-rule" && path[0] === "depth_m") continue;   // held by 4
      tried++;
      const [F, hazards] = changed(row.id, (r) => {
        const last = path[path.length - 1], box = path.slice(0, -1).reduce((o, k) => o[k], r.values);
        box[last] = box[last] === 0 ? 0.05 : box[last] * 1.05;
      });
      if (!fails(F, hazards)) unheld.push(`${row.id} ${path.join(".")}`);
    }
  }
  eq(unheld, [], "c240: changing any number in the file fails a comparison");
  ok(tried > 300, `c240: the numbers of the file were each changed (${tried})`);
  const drop = (list, x) => list.splice(list.indexOf(x), 1);
  ok(fails(...changed("wind-damage-NI", (r) => drop(r.countries, "IN"))), "c240: a code taken out of countries is noticed");
  ok(fails(...changed("wind-damage-NA1", (r) => { delete r.left_out.AR; })), "c240: a code taken out of left_out is noticed");
  ok(fails(...changed("wind-region-rule", (r) => drop(r.values.na1_codes, "MX"))), "c240: a code taken out of na1_codes is noticed");
  ok(wordsAndLists(changed("wind-damage-NA1", (r) => r.changes.pop())[0]).length > 0, "c240: NA1's change taken out is noticed");   // OC has none since c292
}

// ---------------------------------------------------------------- 4. the rows are whole
{
  const ids = FILE.rows.map((r) => r.id);
  eq([ids.length, new Set(ids).size], [86, 86], "c240: 86 rows with unique ids");
  const FIELDS = ["id", "hazard", "quantity", "asset_class", "region", "values", "units", "sources", "licences", "afc_change", "changes"];
  eq(FILE.rows.filter((r) => !FIELDS.every((f) => r[f] !== undefined && r[f] !== "")).map((r) => r.id), [], "c240: every row has every field");
  eq(windRows(FILE).filter((r) => !["countries", "source_countries", "added", "left_out"].every((f) => r[f] !== undefined)).map((r) => r.id), [],
    "c240: every wind-damage row says which places");
  eq(windRows(FILE).length, 10, "c240: ten wind regions");
  eq(FILE.rows.filter((r) => !(Array.isArray(r.hazard) && r.hazard.length && r.hazard.every((h) => HAZARDS.includes(h)))).map((r) => r.id), [],
    "c240: hazard is a list of the four names");
  eq(FILE.rows.filter((r) => r.hazard.includes("wildfire")).map((r) => r.id).sort(),
    ["wildfire-loss", "wind-downtime-days", ...KEYS.map((k) => `wind-multiplier-${k}`), ...KEYS.map((k) => `recapture-${k}`)].sort(),
    "c240: the rows a wildfire figure uses");
  eq(FILE.rows.filter((r) => !same(r.licences, r.sources.map((s) => FILE.sources[s.key]?.licence))).map((r) => r.id), [],
    "c240: each row's licences are its sources' licences");
  eq([...new Set(FILE.rows.flatMap((r) => r.sources.map((s) => s.key)))].sort(), Object.keys(FILE.sources).sort(), "c240: every source exists and is used");
  eq(Object.entries(FILE.sources).filter(([k]) => k !== "afc" && k !== "not_recorded").filter(([, s]) => !/^(https:\/\/|doi:10\.)/.test(s.link)).map(([k]) => k), [],
    "c240: links are addresses or DOIs");
  eq([FILE.sources.afc.link, FILE.sources.not_recorded.link], ["METHODOLOGY.md", null], "c240: the two sources with no address");
  ok(!text.includes("doi.org"), "c240: DOIs are written as doi:10...");
  const curves = FILE.rows.filter((r) => /^flood-damage-(res|com|ind)-/.test(r.id));
  const rule = FILE.rows.find((r) => r.id === "flood-damage-rule");
  eq([curves.length, curves.filter((r) => !same(r.values.depth_m, rule.values.depth_m)).map((r) => r.id)], [18, []], "c240: 18 curves on the rule's depths");
  const numbers = (x) => (typeof x === "number" ? [x] : x && typeof x === "object" ? Object.values(x).flatMap(numbers) : []);
  const unfound = [];
  for (const row of FILE.rows) {
    const where = [row, ...FILE.rows.filter((r) => r.id.endsWith("-rule") && r.hazard.some((h) => row.hazard.includes(h))),
      ...(row.id.startsWith("wind-damage-") ? windRows(FILE) : [])].flatMap((r) => numbers(r.values));
    for (const c of row.changes) {
      if (c.source_value === c.engine_value || (typeof c.engine_value === "number" && !where.includes(c.engine_value))) unfound.push(`${row.id}: ${c.what}`);
    }
  }
  eq(unfound, [], "c240: each change differs from its source and its engine value is in the file");
  eq(FILE.rows.filter((r) => r.sources.some((s) => /^(jrc|hazus)/.test(s.key) && /Tables [\d-]+ to /.test(s.where))).map((r) => r.id), [],
    "c240: no row cites a range of tables");
  eq(wordsAndLists(FILE), [], "c240: the wind rows' changes are the places left out");
  // JRC's 1 is the top of its own curve, not a figure for the share a flood can damage (its advice there is about 0.6).
  const TOP = "top of the curve (JRC: share of its maximum damage value; engine: share of the value the user gives)";
  // JRC's database at 0 m; the report prints two decimals (0.20, 0.02 and 0.02; Tables 3-4, 3-8 and 3-12). 0.026 is the
  // database's; the report's 0.02 is not that figure rounded.
  const AT_0_M = { res: 0.202, com: 0.018, ind: 0.026 };
  const jrcChanges = (r) => [[TOP, 1, 0.6], ...(r.id.endsWith("-NA") ? [["share at 0 m", AT_0_M[r.id.split("-")[2]], 0]] : [])];
  eq(curves.filter((r) => !same(r.changes.map((c) => [c.what, c.source_value, c.engine_value]), jrcChanges(r))).map((r) => r.id), [],
    "c240: a JRC curve lists the top of the curve and, for North America, the share at 0 m, and no other change");
  eq(classLists(FILE), [], "c240: each row names the classes that read it");
  for (const id of ["flood-damage-res-EU", "heat-p50-light"]) {
    const F = JSON.parse(text);
    F.rows.find((r) => r.id === id).asset_class.pop();
    eq(classLists(F), [id], `c240: a class taken out of ${id} is noticed`);
  }
}

// ---------------------------------------------------------------- 5. the worked examples, from the file and from the engine
{
  const R = reader(FILE);
  const near = (engine, file, want, tol, msg) => ok(Math.abs(engine - want) <= tol && Math.abs(file - want) <= tol, `c240: ${msg}: engine ${engine}, file ${file}, want ${want}`);
  near(floodDamageRatio(1.3, "ind", "AS"), R.floodDamage(1.3, "ind", "AS"), 0.34212, 1e-9, "warehouse in Asia, 1.3 m, damage");
  near(floodDowntimeDays(1.3, CLS.warehouse, 0.34212) * (1 - CLS.warehouse.recapture),
    R.floodDowntime(1.3, "warehouse", 0.34212) * (1 - R.v("recapture-warehouse").share_made_up_later), 86.944, 1e-9, "the same flood, days counted");
  near(windDamageRatio(40 / 0.88, VH.WP2), R.windDamage(40 / R.v("wind-damage-rule").ten_to_one_minute_factor, "WP2"), 0.00178674, 5e-9, "office in Manila, 40 m/s");
  near(damageDowntimeDays(0.11, CLS.office), R.downtime(R.v("wildfire-loss").loss_given_fire, "office"), 12.915, 1e-9, "office after a wildfire");
  const oneDay = { hd30: 1, hd35: 1, hd40: 0, hi35: 0, hi39: 0 };
  near(heatImpact(oneDay, CLS.warehouse).lost_days, R.heat(oneDay, "warehouse").lost_days, 0.172771, 5e-7, "warehouse, one day of 35 to 40 C");
}

// ---------------------------------------------------------------- 6. the pages
{
  const method = read("docs/METHODOLOGY.md"), licences = read("DATA-LICENCES.md");
  ok(method.includes("](damage-curves.json)"), "c240: METHODOLOGY links to the file");
  const from = method.indexOf("**Care and nursing homes (changed");
  const care = method.slice(from, method.indexOf("\n- **", from)).replace(/\s+/g, " ");
  ok(from > 0 && care.includes("Table 8-15") && !care.includes("has not been read"), "c240: the care home words no longer say the multipliers are unread");
  eq(["docs/damage-curves.json", "doi:10.1038/s41597-020-00720-x", "doi:10.1038/s41467-021-27328-y"].filter((s) => !licences.includes(s)), [],
    "c240: DATA-LICENCES names the file and both added papers");
}
