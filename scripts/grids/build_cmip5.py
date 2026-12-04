"""CMIP5 RCP change signals for the RCP side of the SSP / RCP toggle (built 4 Dec 2026).

Source: IPCC AR6 Interactive Atlas Dataset, CMIP5 part (Iturbide et al. 2022, IFCA/CSIC, DOI
10.20350/digitalCSIC/15490, CC BY 4.0), 2 degree global grid, one member per CMIP5 model, from
https://data.meteo.unican.es/thredds/fileServer/IPCC/AR6/IA-monthly/raw/CMIP5/<scenario>/<file>.nc

For each variable and RCP (2.6, 4.5, 8.5): per model, the mean over 2020-2039 ("2030"), 2040-2059 ("2050") and
2080-2099 ("2100") minus the mean over 1995-2014 (historical 1995-2005 spliced to the same model's RCP 2006-2014,
so the baseline matches CCKP's), then the median across models. The worker adds these changes to the CCKP
0.25 degree baselines (the delta method), so RCP and SSP values share one baseline.

  t       monthly mean temperature           -> tas_d   (degC change of the annual mean)
  pr      monthly mean precipitation         -> pr_pct  (% change of the annual mean, per model, then median)
  rx5day  monthly maximum 5-day precipitation -> rx5_pct (% change of the annual maximum)
  tx35ba  bias-adjusted monthly days > 35 C   -> hd35_d  (change in days a year)
  tx40ba  bias-adjusted monthly days > 40 C   -> hd40_d
  cdd     annual longest dry spell (< 1 mm)   -> cdd_d   (change in days)
No open CMIP5 source has SPEI-12, days above 30 C or heat-index days; the worker says so in RCP mode.

Usage: python build_cmip5.py --raw <dir> --out <dir>/cmip5_deltas.npz [--vars tx35ba,tx40ba] [--keep]
Downloads each file, processes it, deletes it (unless --keep), so at most about 2 GB is on disk at once.
"""
import argparse, os, subprocess, sys, time
import numpy as np
import netCDF4

BASE = "https://data.meteo.unican.es/thredds/fileServer/IPCC/AR6/IA-monthly/raw/CMIP5/"
RCPS = ["rcp26", "rcp45", "rcp85"]
WIN = {"2030": (2020, 2039), "2050": (2040, 2059), "2100": (2080, 2099)}
VARS = {   # file stem, aggregation over a year, output name, change type
    "tx35ba": ("mon", "sum", "hd35_d", "diff"),
    "tx40ba": ("mon", "sum", "hd40_d", "diff"),
    "cdd": ("yr", "none", "cdd_d", "diff"),
    "t": ("mon", "mean", "tas_d", "diff"),
    "pr": ("mon", "mean", "pr_pct", "pct"),
    "rx5day": ("mon", "max", "rx5_pct", "pct"),
}


def fname(var, scen):
    kind = VARS[var][0]
    if scen == "historical":
        return f"{var}_CMIP5_historical_mon_185001-200512.nc" if kind == "mon" and var not in ("tx35ba", "tx40ba") else \
            (f"{var}_CMIP5_historical_mon_195001-200512.nc" if kind == "mon" else f"{var}_CMIP5_historical_yr_1850-2005.nc")
    return f"{var}_CMIP5_{scen}_mon_200601-210012.nc" if kind == "mon" else f"{var}_CMIP5_{scen}_yr_2006-2100.nc"


def fetch(raw, var, scen):
    f = fname(var, scen)
    p = os.path.join(raw, f)
    if not (os.path.exists(p) and os.path.getsize(p) > 1_000_000):
        for _ in range(4):
            if subprocess.run(["curl", "-sf", "--retry", "3", "-o", p + ".part", f"{BASE}{scen}/{f}"]).returncode == 0:
                os.replace(p + ".part", p)
                break
            time.sleep(10)
        else:
            raise SystemExit(f"download failed: {scen}/{f}")
    return p


def strs(v):
    """Member names: a string variable (the downloaded files) or a (member, maxStrlen) char array (OPeNDAP)."""
    x = v[:]
    if x.ndim == 1:
        return [str(s).strip() for s in x]
    v.set_auto_chartostring(False)
    return ["".join(c.decode(errors="ignore") if isinstance(c, (bytes, np.bytes_)) else "" for c in np.ma.filled(r, b"")).strip("\x00 ")
            for r in v[:]]


class Src:
    def __init__(self, path, var):
        self.d = netCDF4.Dataset(path)
        self.v = self.d.variables[[k for k in self.d.variables if k.startswith(var) and self.d.variables[k].ndim == 4][0]]
        t = self.d.variables["time"]
        dates = netCDF4.num2date(t[:], t.units, getattr(t, "calendar", "standard"))
        self.year = np.array([x.year for x in dates])
        self.models = [f"{m}_{r}" for m, r in zip(strs(self.d.variables["gcm_model"]), strs(self.d.variables["gcm_variant"]))]

    def annual(self, mi, y0, y1, how):
        """Per-year values for years y0..y1 that this file holds: (n_years, lat, lon)."""
        idx = np.nonzero((self.year >= y0) & (self.year <= y1))[0]
        if not len(idx):
            return None
        a = np.ma.filled(self.v[mi, idx[0]:idx[-1] + 1, :, :].astype("f8"), np.nan)
        yrs = self.year[idx[0]:idx[-1] + 1]
        if how == "none":
            return a
        out = []
        for y in np.unique(yrs):
            m = a[yrs == y]
            out.append(np.nansum(m, 0) if how == "sum" else (np.nanmax(m, 0) if how == "max" else np.nanmean(m, 0)))
        return np.array(out)


def run_var(a, var, res):
    kind, how, out, chg = VARS[var]
    hist = Src(fetch(a.raw, var, "historical"), var)
    lat = hist.d.variables["lat"][:]
    lon = hist.d.variables["lon"][:]
    for scen in RCPS:
        t0 = time.time()
        rcp = Src(fetch(a.raw, var, scen), var)
        per = {w: [] for w in WIN}
        used = 0
        for mi, m in enumerate(rcp.models):
            if m not in hist.models:
                continue
            hi = hist.models.index(m)
            b1 = hist.annual(hi, 1995, 2005, how)
            b2 = rcp.annual(mi, 2006, 2014, how)
            if b1 is None or b2 is None:
                continue
            base = np.nanmean(np.concatenate([b1, b2]), 0)
            for w, (y0, y1) in WIN.items():
                f = np.nanmean(rcp.annual(mi, y0, y1, how), 0)
                if chg == "pct":
                    with np.errstate(divide="ignore", invalid="ignore"):
                        d = np.where(base > 1e-9, 100.0 * (f - base) / base, np.nan)
                else:
                    d = f - base
                per[w].append(d)
            used += 1
        for w in WIN:
            res[f"{out}_{scen}_{w}"] = np.nanmedian(np.array(per[w]), 0).astype("f4")
        print(f"{var} {scen}: {used} of {len(rcp.models)} models matched the historical run, {time.time() - t0:.0f} s; "
              f"2100 median of medians {np.nanmedian(res[f'{out}_{scen}_2100']):.2f}", file=sys.stderr, flush=True)
        rcp.d.close()
        if not a.keep:
            os.remove(os.path.join(a.raw, fname(var, scen)))
    res["lat"], res["lon"] = np.asarray(lat, "f4"), np.asarray(lon, "f4")
    res[f"{out}_models"] = np.array([len(hist.models)])
    hist.d.close()
    if not a.keep:
        os.remove(os.path.join(a.raw, fname(var, "historical")))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--vars", default=",".join(VARS))
    ap.add_argument("--keep", action="store_true")
    a = ap.parse_args()
    os.makedirs(a.raw, exist_ok=True)
    res = dict(np.load(a.out)) if os.path.exists(a.out) else {}
    for var in a.vars.split(","):
        if f"{VARS[var][2]}_rcp85_2100" in res:
            print(f"{var}: already in {a.out}", file=sys.stderr)
            continue
        run_var(a, var, res)
        np.savez_compressed(a.out, **res)          # save after each variable, so a failure keeps the earlier ones
    print("done:", sorted(k for k in res if k not in ("lat", "lon")), file=sys.stderr)


if __name__ == "__main__":
    main()
