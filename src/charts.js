// Chart layouts shared by the result card (drawn as interactive SVG) and the PDF (drawn with pdf-lib). Each function
// takes the full screening result and returns { title, subtitle, w, h, items, legend, note } where items are drawing
// primitives in a y-down box of w x h points:
//   { t: "rect", x, y, w, h, fill, stroke, sw, rx, tip, asset }     { t: "line", x1, y1, x2, y2, stroke, sw, dash }
//   { t: "circle", cx, cy, r, fill, stroke, sw, op, tip, asset }    { t: "poly", pts: [[x, y]...], fill, stroke, sw, close }
//   { t: "text", x, y, text, size, fill, anchor, bold }
// No imports: scripts/build-widget.mjs inlines this file into the card. Plain British English, no em dashes.

const CHART_INK = "#22313f", CHART_MUTED = "#6b7785", CHART_GRID = "#dde3ea";
const SCEN_COLOURS = ["#2F855A", "#D69E2E", "#C53030"];         // low, intermediate, very high emissions
const HAZ_COLOURS = { river_flood: "#2B6CB0", coastal_flood: "#0E7C86", tropical_cyclone: "#6B46C1", wildfire: "#DD6B20",
  extreme_heat: "#C53030", temperature_rise: "#B7791F", precipitation_change: "#3182CE", drought: "#975A16", sea_level_rise: "#0891B2" };
const CHART_MONEY = ["river_flood", "coastal_flood", "tropical_cyclone", "wildfire"];

// What "downtime" means, said once for the outputs that print the days with no method text: the text report, the short
// summary, the CSV (and the ZIP's README) and the card's impacts table (c186). It lives here because the card inlines this file.
const DOWNTIME_NOTE = "Downtime for floods is the time to full restoration (repair, drying out, permits and waiting for a contractor), not days closed: a building may be used, or trade, before then. Disruption counts every one of those days, less any output assumed to be made up later. Downtime for cyclones and wildfire is a recovery time read from the damage.";

function chartNum(v) {
  if (v == null || !isFinite(v)) return "-";
  const a = Math.abs(v);
  if (a >= 1e9) return (v / 1e9).toFixed(a >= 1e10 ? 0 : 1) + "bn";
  if (a >= 1e6) return (v / 1e6).toFixed(a >= 1e7 ? 0 : 1) + "m";
  if (a >= 1e3) return (v / 1e3).toFixed(a >= 1e4 ? 0 : 1) + "k";
  return String(Math.round(v));
}
function chartPct(v, d) {
  if (v == null || !isFinite(v)) return "-";
  if (v > 0 && v < 0.001) return "<0.001%";
  return v.toFixed(d == null ? (v >= 1 ? 1 : v >= 0.1 ? 2 : 3) : d) + "%";
}
function chartTextW(s, size) { return String(s).length * size * 0.53; }
function chartFit(s, size, w) {
  s = String(s);
  if (chartTextW(s, size) <= w) return s;
  let n = Math.max(0, Math.floor(w / (size * 0.53)) - 1);
  return n <= 1 ? "" : s.slice(0, n) + "…";
}
function niceMax(v) {
  if (!(v > 0)) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v))), m = v / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
}
// Round tick steps (1, 2, 2.5, 5 x 10^n) and a top that is a whole number of steps.
function niceTicks(max, n) {
  n = n || 4;
  if (!(max > 0)) return { step: 1, top: n, n };
  const raw = max / n, p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p;
  const step = (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
  const k = Math.max(1, Math.ceil(max / step - 1e-9));
  return { step, top: step * k, n: k };
}
function located(r) { return r.assets.filter((a) => a.overall && a.risk); }
// No money chart in a mixed file (c257): sizes could rank one currency against another.
function hasValues(r) { return !r.summary.mixed && located(r).some((a) => a.value); }
function scenKeys(r, fam) { return Object.keys(r.scenarios[fam]); }
function horizonOf(r, id) { return r.horizons.find((h) => h.id === id); }
function bandColour(r, s) { const b = (r.bands || []).find((x) => x.score === s); return b ? b.colour : "#cccccc"; }

// 1. Portfolio expected annual loss (or mean damage % of value) over time, one line per scenario of a family.
function chartScenarios(r, fam, opt) {
  opt = opt || {};
  const W = opt.w || 520, H = opt.h || 250, L = 56, R = 92, T = 16, B = 30;
  const money = hasValues(r);
  const yrs = [{ id: "today", label: "Today" }].concat(r.years.map((y) => ({ id: y.id, label: y.label })));
  const keys = scenKeys(r, fam);
  const val = (hid) => {
    const b = r.summary.by_horizon[hid];
    return money ? (b.annual_loss != null ? b.annual_loss : b.eal) : b.mean_ead_pct;
  };
  const series = keys.map((k, i) => ({ key: k, label: r.scenarios[fam][k].label, colour: SCEN_COLOURS[i],
    pts: yrs.map((y) => ({ y: y.label, v: val(y.id === "today" ? "today" : `${fam}${k}_${y.id}`) || 0 })) }));
  const tk = niceTicks(Math.max(...series.flatMap((s) => s.pts.map((p) => p.v)), 0) * 1.02), maxV = tk.top;
  const xs = (i) => L + (i * (W - L - R)) / (yrs.length - 1), ys = (v) => T + (H - T - B) * (1 - v / maxV);
  const items = [];
  for (let k = 0; k <= tk.n; k++) {
    const v = tk.step * k, y = ys(v);
    items.push({ t: "line", x1: L, y1: y, x2: W - R + 6, y2: y, stroke: CHART_GRID, sw: 0.8 });
    items.push({ t: "text", x: L - 6, y: y + 3.5, text: money ? chartNum(v) : chartPct(v, v === 0 ? 0 : null), size: 9, fill: CHART_MUTED, anchor: "end" });
  }
  yrs.forEach((y, i) => items.push({ t: "text", x: xs(i), y: H - B + 16, text: y.label, size: 10, fill: CHART_INK, anchor: "middle" }));
  const ends = [];
  series.forEach((s, si) => {
    items.push({ t: "poly", pts: s.pts.map((p, i) => [xs(i), ys(p.v)]), stroke: s.colour, sw: 2.2, close: false });
    s.pts.forEach((p, i) => {
      const tip = `${s.label}, ${p.y}: ${money ? chartNum(p.v) + " a year" : chartPct(p.v) + " of value a year"}`;
      if (si === 0) items.push({ t: "circle", cx: xs(i), cy: ys(p.v), r: 4, fill: s.colour, stroke: "#ffffff", sw: 1.2, tip });
      else if (si === 1) items.push({ t: "rect", x: xs(i) - 4, y: ys(p.v) - 4, w: 8, h: 8, fill: s.colour, stroke: "#ffffff", sw: 1.2, tip });
      else items.push({ t: "poly", pts: [[xs(i), ys(p.v) - 5], [xs(i) + 5, ys(p.v) + 4], [xs(i) - 5, ys(p.v) + 4]], fill: s.colour, stroke: "#ffffff", sw: 1.2, close: true, tip });
    });
    ends.push({ y: ys(s.pts[s.pts.length - 1].v), s });
  });
  ends.sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 12) ends[i].y = ends[i - 1].y + 12;
  ends.forEach((e) => items.push({ t: "text", x: W - R + 12, y: e.y + 3.5, text: `${e.s.label} ${money ? chartNum(e.s.pts[e.s.pts.length - 1].v) : chartPct(e.s.pts[e.s.pts.length - 1].v)}`, size: 9.5, fill: e.s.colour, bold: true }));
  return {
    title: money ? "Expected annual loss by scenario" : "Average expected damage by scenario",
    subtitle: money ? "Whole portfolio: damage, plus disruption where revenue is given"
      : r.summary.mixed ? `Mean across assets, % of value a year (no ${r.summary.total_value != null ? "total annual loss" : "money total"}: more than one currency)`
        : "Mean across assets, % of value a year (add values to see money)",
    w: W, h: H, items, legend: series.map((s, i) => ({ label: s.label, colour: s.colour, shape: ["circle", "square", "triangle"][i] })),
  };
}

// 2. Assets by score band for each hazard at one horizon (stacked bars).
function chartHazardBars(r, hid, opt) {
  opt = opt || {};
  const W = opt.w || 520, rowH = 20, T = 6, L = 120, R = 40;
  const A = located(r), n = Math.max(1, A.length), H = T + r.hazards.length * rowH + 22;
  const items = [];
  r.hazards.forEach((z, i) => {
    const y = T + i * rowH;
    items.push({ t: "text", x: L - 8, y: y + 13, text: z.label, size: 9.5, fill: CHART_INK, anchor: "end" });
    let x = L;
    const counts = [0, 0, 0, 0, 0, 0];
    A.forEach((a) => { const s = a.scores[z.id] && a.scores[z.id][hid]; if (s && s.score) counts[s.score]++; });
    const scored = counts.reduce((t, c) => t + c, 0);
    if (!scored) { items.push({ t: "text", x: L + 4, y: y + 13, text: hid === "today" && z.type === "chronic" ? (z.id === "sea_level_rise" ? "Read from the future coastal maps: pick a future horizon" : "Changes from 1995-2014: pick a future horizon") : "No data", size: 9, fill: CHART_MUTED }); return; }
    [5, 4, 3, 2, 1].forEach((b) => {
      if (!counts[b]) return;
      const w = ((W - L - R) * counts[b]) / n;
      items.push({ t: "rect", x, y: y + 3, w: Math.max(1, w - 1), h: rowH - 6, fill: bandColour(r, b), tip: `${z.label}: ${counts[b]} asset${counts[b] === 1 ? "" : "s"} ${((r.bands || []).find((q) => q.score === b) || {}).label || b}` });
      if (w > 16) items.push({ t: "text", x: x + w / 2, y: y + 13, text: String(counts[b]), size: 9, fill: b === 5 || b === 1 ? "#ffffff" : CHART_INK, anchor: "middle", bold: true });
      x += w;
    });
    const hi = counts[4] + counts[5];
    if (hi) items.push({ t: "text", x: W - R + 6, y: y + 13, text: `${hi} High+`, size: 8.5, fill: CHART_MUTED });
  });
  return { title: "Assets by hazard score", subtitle: horizonOf(r, hid).label, w: W, h: H, items,
    legend: [5, 4, 3, 2, 1].map((b) => ({ label: ((r.bands || []).find((q) => q.score === b) || {}).label, colour: bandColour(r, b), shape: "square" })) };
}

// Squarified treemap layout of values (largest first) inside a box.
function squarify(vals, x, y, w, h) {
  const out = [], total = vals.reduce((t, v) => t + v.v, 0) || 1;
  const items = vals.map((v) => ({ ...v, a: (v.v / total) * w * h }));
  let i = 0;
  while (i < items.length) {
    const short = Math.min(w, h);
    let row = [items[i]], best = worst(row, short);
    let j = i + 1;
    while (j < items.length) {
      const next = row.concat([items[j]]), wv = worst(next, short);
      if (wv > best) break;
      row = next; best = wv; j++;
    }
    const s = row.reduce((t, r) => t + r.a, 0);
    if (w >= h) {
      const cw = s / h; let cy = y;
      row.forEach((r) => { const ch = r.a / cw; out.push({ ...r, x, y: cy, w: cw, h: ch }); cy += ch; });
      x += cw; w -= cw;
    } else {
      const ch = s / w; let cx = x;
      row.forEach((r) => { const cw = r.a / ch; out.push({ ...r, x: cx, y, w: cw, h: ch }); cx += cw; });
      y += ch; h -= ch;
    }
    i = j;
  }
  return out;
  function worst(row, side) {
    const s = row.reduce((t, r) => t + r.a, 0), mx = Math.max(...row.map((r) => r.a)), mn = Math.min(...row.map((r) => r.a));
    return Math.max((side * side * mx) / (s * s), (s * s) / (side * side * mn));
  }
}

// 3. Where the expected losses are: one tile per asset, sized by annual loss (or damage %), coloured by its main hazard.
function chartTreemap(r, hid, opt) {
  opt = opt || {};
  const W = opt.w || 520, H = opt.h || 260;
  const money = hasValues(r);
  const share = (r.var && r.var.heatLabourShare) || 0.4;
  const vals = located(r).map((a) => {
    const k = a.risk.per[hid], V = a.value || 0, R = a.revenue || 0, rc = (a.class && a.class.recapture) || 0;
    const part = {};
    CHART_MONEY.forEach((id) => { const b = k.by[id]; if (b) part[id] = money ? V * (b.ead_pct || 0) / 100 + R * (b.downtime_days || 0) * (1 - rc) / 365 : (b.ead_pct || 0); });
    if (money) part.extreme_heat = R * (k.heat_lost_days / 250) * share;
    let main = null, mv = 0;
    Object.keys(part).forEach((id) => { if (part[id] > mv) { mv = part[id]; main = id; } });
    const v = money ? (k.annual_loss || 0) : k.ead_pct;
    return { v, a0: a, k, main, part };
  }).filter((x) => x.v > 0).sort((p, q) => q.v - p.v);
  const items = [];
  if (!vals.length) {
    items.push({ t: "text", x: W / 2, y: H / 2, text: "No expected damage at this horizon", size: 11, fill: CHART_MUTED, anchor: "middle" });
  } else {
    const total = vals.reduce((t, x) => t + x.v, 0);
    squarify(vals, 0, 0, W, H).forEach((c) => {
      const a = c.a0, z = c.main ? r.hazards.find((q) => q.id === c.main) : null;
      const parts = Object.keys(c.part).filter((id) => c.part[id] > 0).sort((p, q) => c.part[q] - c.part[p]).map((id) => `${r.hazards.find((q) => q.id === id).short} ${money ? chartNum(c.part[id]) : chartPct(c.part[id])}`).join(", ");
      const tip = `${a.name}: ${money ? chartNum(c.v) + " a year (" + Math.round((100 * c.v) / total) + "% of the portfolio)" : chartPct(c.v) + " of value a year"}. ${parts || ""}${c.k.heat_lost_days > 0.05 ? `; heat ${Math.round(c.k.heat_lost_days * 10) / 10} working days lost` : ""}`;
      items.push({ t: "rect", x: c.x + 0.5, y: c.y + 0.5, w: Math.max(0, c.w - 1), h: Math.max(0, c.h - 1), fill: z ? HAZ_COLOURS[z.id] : "#9aa5b1", stroke: "#ffffff", sw: 1, tip, asset: a.i });
      if (c.w > 46 && c.h > 22) {
        items.push({ t: "text", x: c.x + 5, y: c.y + 13, text: chartFit(a.name, 9.5, c.w - 10), size: 9.5, fill: "#ffffff", bold: true });
        if (c.h > 34) items.push({ t: "text", x: c.x + 5, y: c.y + 26, text: chartFit(money ? chartNum(c.v) : chartPct(c.v), 9, c.w - 10), size: 9, fill: "#ffffff" });
      }
    });
  }
  const used = [...new Set(vals.map((x) => x.main).filter(Boolean))];
  return { title: money ? "Where the expected losses are" : "Where the expected damage is",
    subtitle: `${horizonOf(r, hid).label}: tile size = ${money ? "annual loss (damage and disruption)" : "damage % of value"}, colour = the hazard behind most of it`, w: W, h: H, items,
    legend: used.map((id) => ({ label: r.hazards.find((q) => q.id === id).short, colour: HAZ_COLOURS[id], shape: "square" })) };
}

// 4. Damage against disruption: x = expected damage % of value a year, y = downtime + heat working days lost a year,
// bubble size = asset value, colour = overall score. Dashed lines at the portfolio medians.
function chartBubbles(r, hid, opt) {
  opt = opt || {};
  const W = opt.w || 520, H = opt.h || 280, L = 50, R = 14, T = 20, B = 34;
  const A = located(r), mixed = r.summary.mixed;   // one size, and no order by value, in a mixed file (c257)
  const pts = A.map((a) => { const k = a.risk.per[hid]; return { a, x: k.ead_pct, y: k.downtime_days + k.heat_lost_days, v: mixed ? 0 : a.value || 0, s: a.overall[hid].score }; });
  const tx = niceTicks(Math.max(...pts.map((p) => p.x), 0.01) * 1.05), ty = niceTicks(Math.max(...pts.map((p) => p.y), 1) * 1.05);
  const mx = tx.top, my = ty.top;
  const vmax = Math.max(...pts.map((p) => p.v), 0);
  const X = (v) => L + ((W - L - R) * v) / mx, Y = (v) => T + (H - T - B) * (1 - v / my);
  const rad = (v) => (vmax > 0 ? 4 + 18 * Math.sqrt(v / vmax) : 7);
  const items = [];
  for (let k = 0; k <= tx.n; k++) {
    items.push({ t: "line", x1: X(tx.step * k), y1: T, x2: X(tx.step * k), y2: H - B, stroke: CHART_GRID, sw: 0.7 });
    items.push({ t: "text", x: X(tx.step * k), y: H - B + 13, text: chartPct(tx.step * k, k === 0 ? 0 : null), size: 8.5, fill: CHART_MUTED, anchor: "middle" });
  }
  for (let k = 0; k <= ty.n; k++) {
    items.push({ t: "line", x1: L, y1: Y(ty.step * k), x2: W - R, y2: Y(ty.step * k), stroke: CHART_GRID, sw: 0.7 });
    items.push({ t: "text", x: L - 5, y: Y(ty.step * k) + 3, text: chartNum(ty.step * k), size: 8.5, fill: CHART_MUTED, anchor: "end" });
  }
  const med = (arr) => { const s = arr.slice().sort((p, q) => p - q); return s.length ? s[Math.floor(s.length / 2)] : 0; };
  const mxm = med(pts.map((p) => p.x)), mym = med(pts.map((p) => p.y));
  if (pts.length >= 4) {
    items.push({ t: "line", x1: X(mxm), y1: T, x2: X(mxm), y2: H - B, stroke: CHART_MUTED, sw: 0.8, dash: [3, 3] });
    items.push({ t: "line", x1: L, y1: Y(mym), x2: W - R, y2: Y(mym), stroke: CHART_MUTED, sw: 0.8, dash: [3, 3] });
    items.push({ t: "text", x: W - R - 4, y: T + 10, text: "Look first", size: 9, fill: CHART_MUTED, anchor: "end", bold: true });
  }
  items.push({ t: "text", x: (L + W - R) / 2, y: H - 6, text: "Expected damage, % of value a year", size: 9, fill: CHART_MUTED, anchor: "middle" });
  items.push({ t: "text", x: L, y: T - 4, text: "Downtime (floods: to full restoration) + working days lost to heat, days a year", size: 9, fill: CHART_MUTED });
  pts.sort((p, q) => q.v - p.v).forEach((p) => {
    const tip = `${p.a.name}: damage ${chartPct(p.x)} a year, downtime ${Math.round(p.a.risk.per[hid].downtime_days * 10) / 10} days (floods: to full restoration), heat ${Math.round(p.a.risk.per[hid].heat_lost_days * 10) / 10} working days lost${p.a.value ? `, value ${chartNum(p.a.value)}` : ""}`;
    items.push({ t: "circle", cx: X(p.x), cy: Y(p.y), r: rad(p.v), fill: bandColour(r, p.s), op: 0.78, stroke: "#ffffff", sw: 1, tip, asset: p.a.i });
  });
  pts.filter((p) => p.x >= mxm && p.y >= mym).slice(0, 5).forEach((p) => items.push({ t: "text", x: X(p.x) + rad(p.v) + 3, y: Y(p.y) + 3, text: chartFit(p.a.name, 8.5, 110), size: 8.5, fill: CHART_INK }));
  return { title: "Damage against disruption", subtitle: `${horizonOf(r, hid).label}: ${mixed ? "" : "bubble size = value, "}colour = overall score`, w: W, h: H, items,
    legend: [5, 4, 3, 2, 1].map((b) => ({ label: ((r.bands || []).find((q) => q.score === b) || {}).label, colour: bandColour(r, b), shape: "circle" })) };
}

// 5. How each asset's expected damage changes from today to a horizon (arrow plot, largest future damage first).
function chartArrows(r, hid, opt) {
  opt = opt || {};
  const W = opt.w || 520, rowH = 18, L = 150, R = 60, T = 6, N = opt.n || 12;
  const rows = located(r).map((a) => ({ a, f: a.risk.per.today.ead_pct, t: a.risk.per[hid].ead_pct })).sort((p, q) => q.t - p.t).slice(0, N);
  const H = T + Math.max(1, rows.length) * rowH + 26;
  const tk = niceTicks(Math.max(...rows.map((x) => Math.max(x.f, x.t)), 0.01) * 1.02), mx = tk.top;
  const X = (v) => L + ((W - L - R) * v) / mx;
  const items = [];
  for (let k = 0; k <= tk.n; k++) {
    items.push({ t: "line", x1: X(tk.step * k), y1: T, x2: X(tk.step * k), y2: H - 22, stroke: CHART_GRID, sw: 0.7 });
    items.push({ t: "text", x: X(tk.step * k), y: H - 10, text: chartPct(tk.step * k, k === 0 ? 0 : null), size: 8.5, fill: CHART_MUTED, anchor: "middle" });
  }
  rows.forEach((x, i) => {
    const y = T + i * rowH + rowH / 2, up = x.t >= x.f, col = up ? "#C53030" : "#2F855A";
    items.push({ t: "text", x: L - 8, y: y + 3, text: chartFit(x.a.name, 9, L - 12), size: 9, fill: CHART_INK, anchor: "end" });
    const x1 = X(x.f), x2 = X(x.t);
    const tip = `${x.a.name}: ${chartPct(x.f)} today, ${chartPct(x.t)} ${horizonOf(r, hid).label}`;
    items.push({ t: "line", x1, y1: y, x2, y2: y, stroke: col, sw: 1.8 });
    items.push({ t: "circle", cx: x1, cy: y, r: 3, fill: "#ffffff", stroke: col, sw: 1.5, tip, asset: x.a.i });
    if (Math.abs(x2 - x1) > 4) {
      const d = up ? -1 : 1;
      items.push({ t: "poly", pts: [[x2, y], [x2 + d * 6, y - 4], [x2 + d * 6, y + 4]], fill: col, close: true, tip, asset: x.a.i });
    } else items.push({ t: "circle", cx: x2, cy: y, r: 3.5, fill: col, tip, asset: x.a.i });
    items.push({ t: "text", x: Math.max(x1, x2) + 9, y: y + 3, text: chartPct(x.t), size: 8.5, fill: col });
  });
  return { title: "How expected damage changes", subtitle: `Today (open circle) to ${horizonOf(r, hid).label} (arrow), % of value a year`, w: W, h: H, items,
    legend: [{ label: "Rises", colour: "#C53030", shape: "line" }, { label: "Falls", colour: "#2F855A", shape: "line" }] };
}

// ---------------------------------------------------------------- the card's flood layer (not used by the PDF)
// The 41 x 41 window of flood squares round an asset, from POST /api/flood-window: squares of about 1 km, or for river
// flood, where the score reads the 90 m map, its `river90` window of 90 m squares, which has the same shape (c053). These
// functions are the whole drawing rule: one places every square, the asset's outline and the dashed ring, one colours them
// with the bands the flood score uses, one words the popup. `win` is the window with its bytes decoded to Uint8Arrays of
// 7 layers x n x n (decimetres: 0 dry, 1 to 254 depth, 255 sea or no data), laid out layer, row, column. A 90 m window
// also has `mask`, n x n flag bytes (1 spurious depths, 2 permanent water, 4 not modelled or outside the grid, 8 a cell
// whose depth AFC does not rely on, though its byte in `river` is still the depth).

// [west, south, east, north] of window square (i, j), counted from the window's north-west corner. Longitudes are not
// wrapped at 180 degrees, so a window across the antimeridian stays continuous.
function floodSquare(win, i, j) {
  return [win.west + j * win.res, win.north - (i + 1) * win.res, win.west + (j + 1) * win.res, win.north - i * win.res];
}

// Whether square (i, j) is drawn grey: JRC marks its depths as possibly spurious (flag 1) and it is not permanent water
// (flag 2, which wins). Never the asset's own square, which holds the depth the score read. A 1 km window has no flags.
function floodGrey(win, i, j) {
  const half = (win.n - 1) / 2;
  if (!win.mask || (i === half && j === half)) return false;
  const f = win.mask[i * win.n + j];
  return (f & 1) !== 0 && (f & 2) === 0;
}

// Whether square (i, j) is caught (c220): AFC does not rely on its depth, which rises steeply (river.js's depthJump: mask
// bit 8). Never the asset's own square. floodJumps: whether the window holds one.
function floodJump(win, i, j) {
  const half = (win.n - 1) / 2;
  if (!win.mask || (i === half && j === half)) return false;
  return (win.mask[i * win.n + j] & 8) !== 0;
}
function floodJumps(win) {
  return !!win.mask && [...win.mask].some((_, k) => floodJump(win, Math.floor(k / win.n), k % win.n));
}

// A GeoJSON FeatureCollection of the squares that are 1 to 254 in at least one layer (a square dry or sea in the layer
// shown is kept, so the layer can change without new data). Each feature has i, j and the raw byte of every layer. A grey
// square (floodGrey) is kept too, with m: 1, and a caught square (floodJump) has m: 2.
function floodSquares(win, fam) {
  const n = win.n, bytes = win[fam], rows = Math.round(180 / win.res), features = [];
  for (let i = 0; i < n; i++) {
    if (win.r0 + i < 0 || win.r0 + i >= rows) continue;
    for (let j = 0; j < n; j++) {
      const props = { i, j };
      let wet = false;
      win.layers.forEach((key, li) => {
        const v = bytes[li * n * n + i * n + j];
        props[key] = v;
        if (v >= 1 && v <= 254) wet = true;
      });
      const grey = floodGrey(win, i, j);
      if (!wet && !grey) continue;
      if (grey) props.m = 1;
      else if (floodJump(win, i, j)) props.m = 2;
      const [w, s, e, nth] = floodSquare(win, i, j);
      features.push({ type: "Feature", properties: props, geometry: { type: "Polygon", coordinates: [[[w, s], [e, s], [e, nth], [w, nth], [w, s]]] } });
    }
  }
  return { type: "FeatureCollection", features };
}

// The line through each caught square of a 90 m window, south-west corner to north-east: a feature of the card's frame
// layer, with kind "jump", i, j and the raw byte of every layer (jumpStroke draws it only where the square is wet).
function jumpLines(win) {
  const n = win.n, rows = Math.round(180 / win.res), out = [];
  for (let i = 0; i < n; i++) {
    if (win.r0 + i < 0 || win.r0 + i >= rows) continue;
    for (let j = 0; j < n; j++) {
      if (!floodJump(win, i, j)) continue;
      const [w, s, e, nth] = floodSquare(win, i, j), props = { kind: "jump", i, j };
      win.layers.forEach((key, li) => { props[key] = win.river[li * n * n + i * n + j]; });
      out.push({ type: "Feature", properties: props, geometry: { type: "LineString", coordinates: [[w, s], [e, nth]] } });
    }
  }
  return out;
}

// The MapLibre fill-color expression for the layer `key`: colours = [band 3, band 4, band 5], bandsDm = the bands in
// decimetres from the reply ([1, 5, 15]: wet, 0.5 m, 1.5 m). The stops sit half a decimetre below each band and at 254.5,
// and a byte is a whole number, so no byte ever equals a stop: 0 is clear, 1-4 band 3, 5-14 band 4, 15-254 band 5, and
// 255 (sea or no data) is clear again.
function floodFill(key, colours, bandsDm) {
  const b = bandsDm || [1, 5, 15], clear = "rgba(0,0,0,0)";
  return ["step", ["get", key], clear, b[0] - 0.5, colours[0], b[1] - 0.5, colours[1], b[2] - 0.5, colours[2], 254.5, clear];
}

// The popup text for a square holding byte v, or null for dry (0) and sea or no data (255). 254 is the cap: 25.4 m or more.
function floodTip(v, what, viewLabel, mapLabel) {
  if (!(v >= 1 && v <= 254)) return null;
  const depth = (v === 254 ? "At least " : "") + (v / 10).toFixed(1) + " m deep";
  return `${depth} in a 1-in-100-year ${what} flood (${viewLabel}; ${mapLabel})`;
}

// The grey of a 90 m square whose depths are not used (floodGrey), and of a caught one (floodJump), which also has a line
// through it in JUMP_INK: the two differ without colour (c220).
const SPURIOUS_GREY = "#A9B1BA";
const JUMP_INK = "#111111";
// What a caught square says, on the card and the still maps: its popup and its legend row.
const JUMP_TIP = "Flooded in the 90 m map, but the depth rises steeply between the 1-in-10-year and the 1-in-100-year flood. AFC does not rely on it, so no depth is shown. It may be real: check the national or local flood map. Inside the dashed line it still counts as flooding nearby.";
const JUMP_LEGEND = "flooded, but AFC does not rely on the depth; inside the dashed line it still counts as flooding nearby";
// `colour` where the byte of layer `key` is 1 to 254 (wet), else clear.
function whereWet(key, colour) { return ["step", ["get", key], "rgba(0,0,0,0)", 0.5, colour, 254.5, "rgba(0,0,0,0)"]; }
// The fill-color of the 90 m river squares: grey where the square has m: 1, and where it has m: 2 and is wet in layer
// `key`; else `expr` (floodFill's). jumpStroke: the line-color of the lines through the caught squares.
function riverFill(expr, key) { return ["case", ["==", ["get", "m"], 1], SPURIOUS_GREY, ["==", ["get", "m"], 2], whereWet(key, SPURIOUS_GREY), expr]; }
function jumpStroke(key) { return whereWet(key, JUMP_INK); }
// The end of the own-square line of a 90 m asset on permanent water (rule 4), "" for any other. Where a square next to it
// is marked (spurious or caught), its depth is the deepest of the unmarked ones (c220).
function waterWords(win) {
  const half = (win.n - 1) / 2;
  if (!win.mask || !(win.mask[half * win.n + half] & 2)) return "";
  let marked = false;
  for (let i = half - 1; i <= half + 1; i++) for (let j = half - 1; j <= half + 1; j++) if (floodGrey(win, i, j) || floodJump(win, i, j)) marked = true;
  return ` (on permanent water: the deepest of the ${marked ? "unmarked " : ""}squares next to it)`;
}

// Which map a view of a 90 m window reads, for the popup: today's 90 m depths, or those with Aqueduct's change applied, or,
// where Aqueduct has no change to carry (the view's notes say so), today's again. `year` is the view's own ("2100").
function river90Label(win, view, year) {
  const v = win.views[view];
  if (v.layer === "hist") return "90 m map";
  if (v.notes.some((n) => n.indexOf("no 1 km change") >= 0)) return "90 m map, today's depths";
  const p = v.layer.split("_");
  return `90 m map with Aqueduct's RCP${p[0].charAt(0)}.${p[0].charAt(1)} change${p[1] !== year ? ` for ${p[1]}` : ""}`;
}

// ---------------------------------------------------------------- the card's layers for the six climate hazards (not used by the PDF)
// The 17 x 17 window of 0.25 degree squares round an asset, from POST /api/hazard-window. Each square's band is AFC's own score
// for that square, worked out by the Worker with the code that scores the asset. `win` is the reply: `views[view].bands` is 289
// digits (0 none, 1 to 5), laid out row, then column, so square (i, j) is digit k = i x n + j.
const CLEAR = "rgba(0,0,0,0)";

// A FeatureCollection with one square for each cell that has a band of 1 to 5 in at least one view. Properties: i, j, k, and
// for each view id its band as a number (a `match` on a string would leave every square clear). The popup's figures stay in
// the reply, read by k. Rows past a pole are skipped and latitudes are kept within 90 degrees.
function climSquares(win) {
  const n = win.n, ids = Object.keys(win.views), features = [];
  for (let i = 0; i < n; i++) {
    if (win.r0 + i < 0 || win.r0 + i >= win.rows) continue;
    for (let j = 0; j < n; j++) {
      const k = i * n + j, props = { i, j, k };
      let any = false;
      for (const id of ids) { const b = Number(win.views[id].bands[k]); props[id] = b; if (b >= 1) any = true; }
      if (!any) continue;
      const [w, s, e, nth] = floodSquare(win, i, j), south = Math.max(-90, s), north = Math.min(90, nth);
      features.push({ type: "Feature", properties: props, geometry: { type: "Polygon", coordinates: [[[w, south], [e, south], [e, north], [w, north], [w, south]]] } });
    }
  }
  return { type: "FeatureCollection", features };
}

// The fill-color expression for the view `viewId`: colours = [band 1, ..., band 5]; band 0 (and a missing property) is clear.
function bandFill(viewId, colours) {
  return ["match", ["get", viewId], 1, colours[0], 2, colours[1], 3, colours[2], 4, colours[3], 5, colours[4], CLEAR];
}

// Sea level rise on the 1 km coastal squares: colours = [band 4, band 5], bandsDm = slr_bands_dm from /api/flood-window ([1, 10]:
// wet, and 1 m). A byte is a whole number and the stops sit half a decimetre below each band, so none equals a stop:
// 0 is clear, 1 to 9 band 4, 10 to 254 band 5, 255 (sea or no data) clear. Bands 3 and 2 are the dashed and dotted rings.
function seaLevelFill(key, colours, bandsDm) {
  const b = bandsDm || [1, 10];
  return ["step", ["get", key], CLEAR, b[0] - 0.5, colours[0], b[1] - 0.5, colours[1], 254.5, CLEAR];
}

// One figure as the popup prints it: rounded toward zero to the measure's decimals, "no data" where there is none, "under 0.01"
// for a rate above zero but below it, a + on a rise, and the unit (or its singular, for 1).
function figureText(m, x) {
  if (x == null) return "no data";
  if (m.under && x > 0 && x < m.under) return `under ${m.under}`;
  const p = 10 ** m.d;
  let s = (Math.sign(x) * Math.floor(Math.abs(x) * p + 1e-9) / p).toFixed(m.d);
  if (m.trim) s = String(Number(s));
  return (m.signed && x >= 0 ? "+" : "") + s + (x === 1 && m.one != null ? m.one : m.unit);
}

// The popup text for climate square k in view `viewId`, or null for band 0. labels = { bands: [null, "Very low", ..., "Very high"],
// view: "2050, SSP5-8.5" }. It prints the figures that set the band (the reply's `measures`, in order) and, for wildfire, how a
// raised band was reached.
function cellTip(reply, k, viewId, labels) {
  const v = reply.views[viewId], b = v ? Number(v.bands[k]) : 0;
  if (!(b >= 1 && b <= 5)) return null;
  const figs = reply.measures.map((m) => {
    const x = (m.where === "fixed" ? reply.fixed : v)[m.key]?.[k];
    return m.omitNull && x == null ? "" : m.label.replace("_", figureText(m, x));
  }).join("");
  let tip = `${labels.bands[b]}: ${reply.legend[b - 1]}. ${figs.charAt(0).toUpperCase() + figs.slice(1)}.`;
  const r = v.raised ? Number(v.raised[k]) : 0;
  if (r === 1) tip += ` Raised one band from ${labels.bands[b - 1]} (${reply.legend[b - 2]}) because fire weather days rise by half or more.`;
  if (r === 2) tip += ` Raised one band from ${labels.bands[b - 1]} (${reply.legend[b - 2]}) because it gets at least 1.0 C warmer and drier (SPEI-12 down 0.3 or more).`;
  return `${tip} ${labels.view}.`;
}

// ---------------------------------------------------------------- the compare swipe on the squares (not used by the PDF)
// A divider over the map shows view A left of it and view B right of it. The map cannot rotate or pitch, so a vertical screen line is one
// meridian and the cut falls between whole columns of the window. These four functions are the whole rule; no score is involved.
// `win` is a window reply (west in degrees, not wrapped; res in degrees; n squares across); `lng` is what the map gives for the divider's
// screen x, in any world copy.
function swipeShift(win, lng) { return 360 * Math.round((win.west + (win.n * win.res) / 2 - lng) / 360); }

// The number of columns left of the divider, 0 to n: a square is on the left when its centre is left of the divider (a centre exactly
// on it goes left). Squares with j below this show view A.
function swipeColumn(win, lng) {
  return Math.min(win.n, Math.max(0, Math.round((lng + swipeShift(win, lng) - win.west) / win.res)));
}

// The longitude, in `lng`'s own world copy, of the edge between columns jx - 1 and jx, so the card can draw the line where the colours
// change. Null when the divider is outside the window (more than 0 to n columns from its west edge): the card then draws it where it is.
function swipeEdge(win, jx, lng) {
  const shift = swipeShift(win, lng), x = (lng + shift - win.west) / win.res;
  return x < 0 || x > win.n ? null : win.west + jx * win.res - shift;
}

// The fill-color for the two views: all A when the divider is at or past the window's east edge, all B at or before its west edge,
// else one `case` on the square's column j (a number on every feature).
function swipeFill(fillA, fillB, jx, n) {
  if (jx >= n) return fillA;
  if (jx <= 0) return fillB;
  return ["case", ["<", ["get", "j"], jx], fillA, fillB];
}

// View B when Compare is switched on: { year, scen }. `top` is the family's last scenario (scenKeys, in order). B is 2100 under
// `top`, unless A is already that, when B is Today, or 2050 under `top` for a chronic hazard (which has no Today view).
function compareDefault(fam, scenKeys, horizonA, chronic) {
  const top = scenKeys[scenKeys.length - 1];
  if (horizonA !== `${fam}${top}_2100`) return { year: "2100", scen: top };
  return { year: chronic ? "2050" : "today", scen: top };
}

export { DOWNTIME_NOTE, chartScenarios, chartHazardBars, chartTreemap, chartBubbles, chartArrows, chartNum, chartPct, chartTextW, chartFit, HAZ_COLOURS, SCEN_COLOURS,
  floodSquare, floodSquares, floodFill, floodTip, floodGrey, riverFill, river90Label, SPURIOUS_GREY, climSquares, bandFill,
  seaLevelFill, figureText, cellTip, swipeColumn, swipeEdge, swipeFill, compareDefault,
  floodJump, floodJumps, jumpLines, jumpStroke, waterWords, JUMP_INK, JUMP_TIP, JUMP_LEGEND };
