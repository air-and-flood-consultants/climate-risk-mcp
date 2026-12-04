"""Builds the 0.25 degree hazard grid the worker reads (public/grids/clim/<ty>-<tx>.bin, gzip). v2, 4 Dec 2026.

One global grid on the World Bank CCKP layout: 721 rows (90N to 90S, centres every 0.25 deg) x 1440
columns (180W to 179.75E). Tiles of 40 x 40 cells, layer-major, int16 little-endian, -32768 = no data.
Layers (see LAYERS below for names and scales):
  * World Bank CCKP CMIP6 0.25 deg ensemble medians (CC BY 4.0): mean temperature, days above 30, 35 and 40C,
    days with a heat index of 35 and 39C or more, tropical nights, annual precipitation, wettest 5-day total
    (rx5day), SPEI-12 drought index, longest dry spell; 1995-2014 and SSP1-2.6 / SSP2-4.5 / SSP5-8.5 for
    2020-2039 ("2030"), 2040-2059 ("2050") and 2080-2099 ("2100").
  * CMIP5 RCP2.6 / 4.5 / 8.5 change signals from the IPCC AR6 Interactive Atlas (CC BY 4.0), median of 21-29
    models on a 2 degree grid, made by build_cmip5.py and interpolated here: changes in mean temperature, days
    above 35 and 40C, annual precipitation (%), rx5day (%) and longest dry spell, same three windows.
  * STORM tropical cyclone wind speeds (Bloemendaal et al. 2020, 2022; CC0), made by build_storm.py: 10-minute wind
    at return periods 10 to 1000 years, present day and the median of four high-emissions mid-century models.
  * Fire weather change (Quilcaille et al. 2023, CC BY 4.0), made by build_fwi.py: days a year with the Canadian Fire
    Weather Index above its 95th percentile, future over 1995-2014, median of 14-16 CMIP6 models (2.5 deg, interpolated).
  * Population density from GPW v4 rev 11 (CIESIN, CC BY 4.0) via World Bank CCKP, to damp wildfire at dense sites.
  * NASA / IPCC AR6 regional sea level change on CCKP (1 deg, metres from 2005): SSP1-2.6 / 2-4.5 / 5-8.5,
    2020, 2050 and 2100.
  * NOAA IBTrACS v04r01 since 1980 (public domain): annual rate of tropical cyclones passing within
    100 km at >= 34, 64 and 96 kt, and the highest wind recorded within 100 km.
  * GFED5 burned area 2001-2020 (CC BY 4.0, Chen et al. 2023): mean annual burned fraction of the cell,
    excluding cropland burning, and the number of years with any such burning.

Usage: python build_clim.py --raw <download dir> --out <server/public/grids/clim> [--manifest <src/grids.generated.js>]
       [--cmip5 <cmip5_deltas.npz>] [--flopros <flopros.npz>] [--storm <storm.npz>] [--fwi <fwi.npz>]
The raw download dir holds cckp/*.nc, msl/*.nc, ibtracs/IBTrACS.since1980.v04r01.nc, gfed/x/BA*.nc, ne/.
"""
import argparse, csv, glob, gzip, json, math, os, sys
import numpy as np
import netCDF4

ROWS, COLS, TILE, RES = 721, 1440, 40, 0.25
SCEN = [("126", "ssp126"), ("245", "ssp245"), ("585", "ssp585")]
PERIODS = [("2030", "2020-2039"), ("2050", "2040-2059"), ("2100", "2080-2099")]
FUT = [(s, p) for s, _ in SCEN for p, _ in PERIODS]
RCPS = ["26", "45", "85"]
RFUT = [(r, p) for r in RCPS for p, _ in PERIODS]
STORM_RPS = [10, 20, 50, 100, 200, 500, 1000]
MSL_Y = ["2020", "2050", "2100"]


def ssp(s):
    return f"SSP{s[0]}-{s[1]}.{s[2]}"


def layer_names():
    L = []
    def block(name, scale, unit, label, hist=True):
        if hist:
            L.append((f"{name}_hist", scale, unit, f"{label}, 1995-2014"))
        L.extend((f"{name}_{s}_{p}", scale, unit, f"{label}, {ssp(s)} {p}") for s, p in FUT)
    L.append(("tas_hist", 100, "degC", "Mean annual temperature, 1995-2014"))
    L.extend((f"tas_d_{s}_{p}", 100, "degC", f"Change in mean temperature, {ssp(s)} {p}") for s, p in FUT)
    block("hd30", 10, "days", "Days a year above 30C")
    block("hd35", 10, "days", "Days a year above 35C")
    block("hd40", 10, "days", "Days a year above 40C")
    block("hi35", 10, "days", "Days a year with a heat index of 35C or more")
    block("hi39", 10, "days", "Days a year with a heat index of 39C or more")
    block("tr", 10, "days", "Tropical nights a year (minimum above 20C)")
    L.append(("pr_hist", 1, "mm", "Annual precipitation, 1995-2014"))
    L.extend((f"pr_pct_{s}_{p}", 10, "%", f"Change in annual precipitation, {ssp(s)} {p}") for s, p in FUT)
    L.append(("rx5_hist", 10, "mm", "Wettest 5 days of the year, 1995-2014"))
    L.extend((f"rx5_d_{s}_{p}", 10, "mm", f"Change in wettest 5 days, {ssp(s)} {p}") for s, p in FUT)
    block("spei", 100, "index", "SPEI-12 drought index")
    block("cdd", 10, "days", "Longest dry spell (days under 1 mm)")
    for nm, sc, un, lb in [("tas_d", 100, "degC", "Change in mean temperature"), ("hd35_d", 10, "days", "Change in days above 35C"),
                           ("hd40_d", 10, "days", "Change in days above 40C"), ("pr_pct", 10, "%", "Change in annual precipitation"),
                           ("rx5_pct", 10, "%", "Change in wettest 5 days"), ("cdd_d", 10, "days", "Change in longest dry spell")]:
        L.extend((f"{nm}_r{r}_{p}", sc, un, f"{lb}, CMIP5 RCP{r[0]}.{r[1]} {p}") for r, p in RFUT)
    L += [("tc34", 1000, "per year", "Tropical cyclones a year passing within 100 km at 34 kt or more (1980-2024)"),
          ("tc64", 1000, "per year", "Tropical cyclones a year passing within 100 km at 64 kt or more (1980-2024)"),
          ("tc96", 1000, "per year", "Tropical cyclones a year passing within 100 km at 96 kt or more (1980-2024)"),
          ("tcmax", 1, "kt", "Highest tropical cyclone wind recorded within 100 km (1980-2024)")]
    L += [(f"storm_{rp}_hist", 10, "m/s", f"STORM 10-minute wind, 1-in-{rp}-year, present day") for rp in STORM_RPS]
    L += [(f"storm_{rp}_fut", 10, "m/s", f"STORM 10-minute wind, 1-in-{rp}-year, high emissions mid-century (median of 4 models)") for rp in STORM_RPS]
    L += [("fire_bf", 10000, "fraction per year", "Mean annual burned fraction, excluding cropland (2001-2020)"),
          ("fire_yrs", 1, "years", "Years with any non-cropland burning, of 20 (2001-2020)")]
    L += [(f"fwi_{s}_{p}", 100, "ratio", f"Fire weather days (FWI above the 95th percentile) relative to 1995-2014, {ssp(s)} {p}") for s, p in FUT]
    L += [(f"msl_{s}_{y}", 1000, "m", f"Regional sea level change from 2005, {ssp(s)} {y}") for s, _ in SCEN for y in MSL_Y]
    L += [("popd", 1, "people per km2", "Population density, GPW v4 rev 11, 1995-2014 mean (via World Bank CCKP)")]
    L += [("prot_riv", 1, "years", "River flood protection standard (FLOPROS, return period)"),
          ("prot_coast", 1, "years", "Coastal flood protection standard (FLOPROS, return period)"),
          ("country", 1, "index", "Country (Natural Earth 1:50m), 1-based index into the manifest's countries")]
    return L


def cckp(raw, kind, var, scen, per):
    f = os.path.join(raw, "cckp", f"{kind}-{var}-annual-mean_cmip6-x0.25_ensemble-all-{scen}_climatology_median_{per}.nc")
    d = netCDF4.Dataset(f)
    name = [v for v in d.variables if v.startswith(f"{kind}-{var}-")][0]
    a = np.ma.filled(d.variables[name][:].astype("f8"), np.nan).squeeze()
    lat = d.variables["lat"][:]
    if lat[0] < lat[-1]:          # stored south to north: flip to north first
        a = a[::-1]
    assert a.shape == (ROWS, COLS), (f, a.shape)
    return a


CENTRE_LAT = 90 - np.arange(ROWS) * RES
CENTRE_LON = -180 + np.arange(COLS) * RES


def regrid(lat, lon, a, method="linear"):
    """Any regular lat/lon grid (either row order, lon -180..180 or 0..360) onto the CCKP 0.25 deg centres."""
    lat = np.asarray(lat, "f8"); lon = np.asarray(lon, "f8"); a = np.asarray(a, "f8")
    if lat[0] > lat[-1]:
        lat, a = lat[::-1], a[::-1]
    lon = ((lon + 180) % 360) - 180
    o = np.argsort(lon); lon, a = lon[o], a[:, o]
    lon = np.concatenate([lon[-1:] - 360, lon, lon[:1] + 360]); a = np.concatenate([a[:, -1:], a, a[:, :1]], 1)
    fy = np.interp(CENTRE_LAT, lat, np.arange(len(lat)))
    fx = np.interp(CENTRE_LON, lon, np.arange(len(lon)))
    if method == "nearest":
        return a[np.round(fy).astype(int)][:, np.round(fx).astype(int)]
    y0 = np.floor(fy).astype(int); x0 = np.floor(fx).astype(int)
    y1 = np.minimum(y0 + 1, len(lat) - 1); x1 = np.minimum(x0 + 1, len(lon) - 1)
    wy = (fy - y0)[:, None]; wx = (fx - x0)[None, :]
    q = [a[y0][:, x0], a[y0][:, x1], a[y1][:, x0], a[y1][:, x1]]
    w = [(1 - wy) * (1 - wx), (1 - wy) * wx, wy * (1 - wx), wy * wx]
    num = sum(np.where(np.isnan(v), 0, v) * ww for v, ww in zip(q, w))
    den = sum(np.where(np.isnan(v), 0, 1) * ww for v, ww in zip(q, w))
    with np.errstate(invalid="ignore", divide="ignore"):
        return np.where(den > 0.25, num / den, np.nan)


def ncgrid(path):
    d = netCDF4.Dataset(path)
    name = [k for k in d.variables if d.variables[k].ndim >= 2 and k not in ("lat_bnds", "lon_bnds", "time_bnds")][0]
    return d.variables["lat"][:], d.variables["lon"][:], np.ma.filled(d.variables[name][:].astype("f8"), np.nan).squeeze()


def fill_coast(a, steps=3):
    """Ocean cells next to land take the mean of their valid neighbours (a few cells out), so a point on the
    coast never lands on no data."""
    a = a.copy()
    for _ in range(steps):
        m = np.isnan(a)
        if not m.any():
            break
        s = np.zeros_like(a); n = np.zeros_like(a)
        for dr in (-1, 0, 1):
            for dc in (-1, 0, 1):
                if dr == dc == 0:
                    continue
                sh = np.roll(np.roll(a, dr, 0), dc, 1)
                ok = ~np.isnan(sh)
                s[ok] += sh[ok]; n[ok] += 1
        g = m & (n > 0)
        a[g] = s[g] / n[g]
    return a


def ibtracs(raw):
    """Per cell: storms passing within 100 km at >= 34/64/96 kt (counts), and the highest wind, 1980-2024.
    Reads IBTrACS.since1980.v04r01.nc (NCEI netCDF, 11 MB); USA_WIND (1-minute sustained) where present, else WMO_WIND.
    Extratropical (ET) and disturbance (DS) points are left out."""
    d = netCDF4.Dataset(os.path.join(raw, "ibtracs", "IBTrACS.since1980.v04r01.nc"))
    season = d.variables["season"][:]
    lat_a = np.ma.filled(d.variables["lat"][:].astype("f8"), np.nan)
    lon_a = np.ma.filled(d.variables["lon"][:].astype("f8"), np.nan)
    uw = np.ma.filled(d.variables["usa_wind"][:].astype("f8"), np.nan)
    ww = np.ma.filled(d.variables["wmo_wind"][:].astype("f8"), np.nan)
    wind = np.where(np.isnan(uw), ww, uw)
    nat = d.variables["nature"][:]
    nat = np.char.add(nat[..., 0].astype("U1"), nat[..., 1].astype("U1"))
    storms = {}
    for k in range(lat_a.shape[0]):
        if not (1980 <= int(season[k]) <= 2024):
            continue
        ok = ~np.isnan(lat_a[k]) & ~np.isnan(lon_a[k]) & ~np.isin(nat[k], ["ET", "DS"])
        pts = [(float(la), float(lo), (None if np.isnan(w) else float(w))) for la, lo, w in zip(lat_a[k][ok], lon_a[k][ok], wind[k][ok])]
        if pts:
            storms[k] = pts
    years = 2024 - 1980 + 1
    cnt = {t: np.zeros((ROWS, COLS), np.int32) for t in (34, 64, 96)}
    vmax = np.zeros((ROWS, COLS), np.float32)
    R = 100.0  # km
    for sid, pts in storms.items():
        smax = np.zeros((ROWS, COLS), np.float32)
        touched = []
        dense = []
        for (la1, lo1, w1), (la2, lo2, w2) in zip(pts, pts[1:] + pts[-1:]):
            if w1 is None and w2 is None:
                continue
            w1 = w1 if w1 is not None else w2; w2 = w2 if w2 is not None else w1
            dlo = ((lo2 - lo1 + 180) % 360) - 180
            n = max(1, int(math.hypot(la2 - la1, dlo) / 0.1))
            for k in range(n):
                f = k / n
                dense.append((la1 + f * (la2 - la1), lo1 + f * dlo, w1 + f * (w2 - w1)))
        for la, lo, w in dense:
            if w < 34:
                continue
            lo = ((lo + 180) % 360) - 180
            r0 = int(round((90 - la) / RES)); c0 = int(round((lo + 180) / RES)) % COLS
            dr = int(math.ceil(R / 111.2 / RES)) + 1
            dc = int(math.ceil(R / (111.2 * max(0.05, math.cos(math.radians(la)))) / RES)) + 1
            rr = np.arange(max(0, r0 - dr), min(ROWS, r0 + dr + 1))
            cc = np.arange(c0 - dc, c0 + dc + 1) % COLS
            plat = 90 - rr * RES
            plon = -180 + cc * RES
            dy = (plat[:, None] - la) * 111.2
            dx = (((plon[None, :] - lo + 180) % 360) - 180) * 111.2 * np.cos(np.radians((plat[:, None] + la) / 2))
            inside = (dx * dx + dy * dy) <= R * R
            sub = smax[np.ix_(rr, cc)]
            sub[inside] = np.maximum(sub[inside], w)
            smax[np.ix_(rr, cc)] = sub
        for t in (34, 64, 96):
            cnt[t] += (smax >= t)
        vmax = np.maximum(vmax, smax)
    print(f"IBTrACS: {len(storms)} storms 1980-2024", file=sys.stderr)
    return {t: cnt[t] / years for t in cnt}, vmax


def gfed(raw):
    files = sorted(f for f in glob.glob(os.path.join(raw, "gfed", "x", "BA*.nc")) if 2001 <= int(os.path.basename(f)[2:6]) <= 2020)
    assert len(files) == 240, len(files)
    tot = None; yrs = None; cur_year = None; year_ba = None
    for f in files:
        d = netCDF4.Dataset(f)
        a = np.ma.filled(d.variables["Total"][:].astype("f8"), 0).squeeze() - np.ma.filled(d.variables["Crop"][:].astype("f8"), 0).squeeze()
        a = np.clip(a, 0, None)
        lat = d.variables["lat"][:]
        if lat[0] < lat[-1]:
            a = a[::-1]
        y = int(os.path.basename(f)[2:6])
        if tot is None:
            tot = np.zeros_like(a); yrs = np.zeros_like(a)
        if y != cur_year:
            if year_ba is not None:
                yrs += year_ba > 0
            cur_year = y; year_ba = np.zeros_like(a)
        year_ba += a; tot += a
    yrs += year_ba > 0
    mean_ba = tot / 20.0                                       # km2 per year, GFED 0.25 deg cells (720 rows, centred)
    edges = np.radians(np.linspace(90, -90, 721))
    area = 6371.0 ** 2 * np.radians(0.25) * np.abs(np.sin(edges[:-1]) - np.sin(edges[1:]))   # km2 per row
    bf = mean_ba / area[:, None]
    # GFED cells are centred on x.125; average the 2 x 2 cells around each CCKP centre (x.00)
    def regrid(g):
        out = np.full((ROWS, COLS), np.nan)
        gp = np.vstack([g[:1], g, g[-1:]])                    # pad north/south
        gr = np.concatenate([gp, gp[:, :1]], axis=1)           # wrap east
        out[:, :] = (gr[:-1, :-1] + gr[1:, :-1] + gr[:-1, 1:] + gr[1:, 1:]) / 4.0
        out = np.roll(out, 1, axis=1)                          # column c centre -180+0.25c sits between GFED c-1 and c
        return out
    return regrid(bf), regrid(yrs.astype("f8"))


def countries(raw):
    """Country of each cell centre (Natural Earth 1:50m admin 0); sea cells within 3 cells of land take the
    commonest neighbouring country. Returns (grid of 1-based indices, 0 = none; [[iso2, name, continent, subregion], ...])."""
    import shapely
    from shapely.geometry import shape
    gj = json.load(open(os.path.join(raw, "ne", "ne_50m_admin_0_countries.geojson")))
    lat = 90 - np.arange(ROWS) * RES
    lon = -180 + np.arange(COLS) * RES
    LON, LAT = np.meshgrid(lon, lat)
    out = np.zeros((ROWS, COLS), np.int16)
    names = []
    for f in gj["features"]:
        p = f["properties"]
        iso = p.get("ISO_A2_EH") if p.get("ISO_A2_EH") not in (None, "-99") else p.get("ISO_A2")
        names.append([iso if iso not in (None, "-99") else "", p.get("NAME") or p.get("ADMIN"), p.get("CONTINENT") or "", p.get("SUBREGION") or ""])
        g = shape(f["geometry"])
        x0, y0, x1, y1 = g.bounds
        r = (LAT >= y0 - RES) & (LAT <= y1 + RES) & (LON >= x0 - RES) & (LON <= x1 + RES)
        idx = np.nonzero(r)
        if not len(idx[0]):
            continue
        inside = shapely.contains_xy(g, LON[idx], LAT[idx])
        out[idx[0][inside], idx[1][inside]] = len(names)
    for _ in range(3):
        m = out == 0
        best = np.zeros_like(out)
        for dr in (-1, 0, 1):
            for dc in (-1, 0, 1):
                sh = np.roll(np.roll(out, dr, 0), dc, 1)
                best = np.where((best == 0) & (sh > 0), sh, best)
        out = np.where(m, best, out)
    return out, names


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--manifest")
    ap.add_argument("--no-ibtracs", action="store_true", help="testing only: cyclone layers left as no data")
    ap.add_argument("--cmip5", help="cmip5_deltas.npz from build_cmip5.py (RCP layers; no data without it)")
    ap.add_argument("--flopros", help="flopros.npz from build_flopros.py (protection layers; no data without it)")
    ap.add_argument("--storm", help="storm.npz from build_storm.py (cyclone wind layers; no data without it)")
    ap.add_argument("--fwi", help="fwi.npz from build_fwi.py (fire weather change; no data without it)")
    a = ap.parse_args()
    layers = layer_names()
    data = {}
    H = "1995-2014"
    data["tas_hist"] = cckp(a.raw, "climatology", "tas", "historical", H)
    data["pr_hist"] = cckp(a.raw, "climatology", "pr", "historical", H)
    data["rx5_hist"] = cckp(a.raw, "climatology", "rx5day", "historical", H)
    data["spei_hist"] = fill_coast(cckp(a.raw, "climatology", "spei12", "historical", H))
    counts = {"hd30": "hd30", "hd35": "hd35", "hd40": "hd40", "hi35": "hi35", "hi39": "hi39", "tr": "tr", "cdd": "cdd"}
    for nm, var in counts.items():
        data[f"{nm}_hist"] = cckp(a.raw, "climatology", var, "historical", H)
    for s, sc in SCEN:
        for p, per in PERIODS:
            data[f"tas_d_{s}_{p}"] = cckp(a.raw, "anomaly", "tas", sc, per)
            data[f"pr_pct_{s}_{p}"] = cckp(a.raw, "anomaly", "prpercnt", sc, per)
            data[f"rx5_d_{s}_{p}"] = cckp(a.raw, "anomaly", "rx5day", sc, per)
            data[f"spei_{s}_{p}"] = fill_coast(cckp(a.raw, "climatology", "spei12", sc, per))
            for nm, var in counts.items():
                data[f"{nm}_{s}_{p}"] = cckp(a.raw, "climatology", var, sc, per)
    if a.cmip5:
        c5 = np.load(a.cmip5)
        for nm in ("tas_d", "hd35_d", "hd40_d", "pr_pct", "rx5_pct", "cdd_d"):
            for r, p in RFUT:
                key = f"{nm}_rcp{r}_{p}"
                data[f"{nm}_r{r}_{p}"] = regrid(c5["lat"], c5["lon"], c5[key]) if key in c5.files else np.full((ROWS, COLS), np.nan)
    else:
        for nm in ("tas_d", "hd35_d", "hd40_d", "pr_pct", "rx5_pct", "cdd_d"):
            for r, p in RFUT:
                data[f"{nm}_r{r}_{p}"] = np.full((ROWS, COLS), np.nan)
    st = np.load(a.storm) if a.storm else None
    for i, rp in enumerate(STORM_RPS):
        data[f"storm_{rp}_hist"] = st["hist"][i].astype("f8") if st is not None else np.full((ROWS, COLS), np.nan)
        data[f"storm_{rp}_fut"] = st["fut"][i].astype("f8") if st is not None else np.full((ROWS, COLS), np.nan)
    for s, sc in SCEN:
        for y in MSL_Y:
            la, lo, g = ncgrid(os.path.join(a.raw, "msl", f"climatology-msl-annual-mean_nasa-msl-x1_nasa-cmip6-v1-{sc}_climatology_median_{y}.nc"))
            data[f"msl_{s}_{y}"] = fill_coast(regrid(la, lo, g), steps=8)
    pf = os.path.join(a.raw, "pop", "climatology-popcount-annual-mean_pop-x0.25_gpw-v4-rev11-historical_climatology_mean_1995-2014.nc")
    if os.path.exists(pf):
        la, lo, g = ncgrid(pf)
        cnt = regrid(la, lo, g, "nearest")
        edges = np.radians(np.concatenate([[90], 90 - (np.arange(ROWS) + 0.5) * RES]).clip(-90, 90))
        area = 6371.0 ** 2 * np.radians(RES) * np.abs(np.sin(edges[:-1]) - np.sin(edges[1:]))   # km2 per row
        data["popd"] = np.clip(cnt / area[:, None], 0, 32000)
    else:
        data["popd"] = np.full((ROWS, COLS), np.nan)
    fw = np.load(a.fwi) if a.fwi else None
    for s, p in FUT:
        key = f"ssp{s}_{p}"
        data[f"fwi_{s}_{p}"] = regrid(fw["lat"], fw["lon"], fw[key]) if fw is not None and key in fw.files else np.full((ROWS, COLS), np.nan)
    if a.flopros:
        fp = np.load(a.flopros)
        data["prot_riv"], data["prot_coast"] = fp["riv"].astype("f8"), fp["coast"].astype("f8")
    else:
        data["prot_riv"] = data["prot_coast"] = np.full((ROWS, COLS), np.nan)
    if a.no_ibtracs:
        data["tc34"] = data["tc64"] = data["tc96"] = data["tcmax"] = np.full((ROWS, COLS), np.nan)
    else:
        rates, vmax = ibtracs(a.raw)
        data["tc34"], data["tc64"], data["tc96"], data["tcmax"] = rates[34], rates[64], rates[96], vmax
    data["fire_bf"], data["fire_yrs"] = gfed(a.raw)
    cgrid, cnames = countries(a.raw)
    data["country"] = np.where(cgrid > 0, cgrid, np.nan).astype("f8")
    land = ~np.isnan(data["spei_hist"])          # land (plus a coastal fringe); tiles without any are skipped
    stack = np.full((len(layers), ROWS, COLS), -32768, np.int16)
    for i, (name, scale, _, _) in enumerate(layers):
        v = data[name] * scale
        ok = np.isfinite(v)
        stack[i][ok] = np.clip(np.round(v[ok]), -32767, 32767).astype(np.int16)
    os.makedirs(a.out, exist_ok=True)
    n = 0
    for ty in range(math.ceil(ROWS / TILE)):
        for tx in range(COLS // TILE):
            r0, c0 = ty * TILE, tx * TILE
            if not land[r0:r0 + TILE, c0:c0 + TILE].any():
                continue
            t = np.full((len(layers), TILE, TILE), -32768, np.int16)
            blk = stack[:, r0:r0 + TILE, c0:c0 + TILE]
            t[:, :blk.shape[1], :blk.shape[2]] = blk
            with open(os.path.join(a.out, f"{ty}-{tx}.bin"), "wb") as fh:
                fh.write(gzip.compress(t.astype("<i2").tobytes(), 9))
            n += 1
    man = {"grid": "clim", "rows": ROWS, "cols": COLS, "tile": TILE, "res": RES, "lat0": 90, "lon0": -180, "centred": True,
           "dtype": "int16", "nodata": -32768, "tiles": n, "countries": cnames,
           "layers": [{"name": nm, "scale": sc, "unit": u, "label": lb} for nm, sc, u, lb in layers]}
    print(json.dumps({k: v for k, v in man.items() if k != "layers"}), file=sys.stderr)
    if a.manifest:
        with open(a.manifest, "w") as fh:
            fh.write("// GENERATED by scripts/grids/build_clim.py. Do not edit.\nexport default " + json.dumps(man) + ";\n")


if __name__ == "__main__":
    main()
