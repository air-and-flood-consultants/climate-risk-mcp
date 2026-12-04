"""Fire weather change on the 0.25 degree CCKP grid, for build_clim.py --fwi (built 4 Dec 2026).

Source: Quilcaille et al. (2023), "Fire weather index data under historical and SSP projections in CMIP6 from 1850 to
2100", ESSD 15, 2153-2177; data doi 10.3929/ethz-b-000583391 (CC BY 4.0). Indicator fwixd: days a year with a Canadian
Fire Weather Index above the 95th percentile of the reference period, minimum-humidity version (fwixd_hursmin.zip),
2.5 degree grid, one file per model, scenario and member.

For each model (first member in the archive): mean fwixd over 2020-2039, 2040-2059 and 2080-2099 under SSP1-2.6,
SSP2-4.5 and SSP5-8.5, divided by the model's 1995-2014 historical mean. The median ratio across models is interpolated to 0.25 degree. The worker
multiplies today's burn probability (GFED5) by this ratio, capped at 3, as a screening assumption.

Usage: python build_fwi.py --zip <fwixd_hursmin.zip> --out <fwi.npz>
"""
import argparse, collections, os, re, sys, tempfile, zipfile
import numpy as np
import netCDF4

SCEN = ["ssp126", "ssp245", "ssp585"]
WIN = {"2030": (2020, 2039), "2050": (2040, 2059), "2100": (2080, 2099)}
NAME = re.compile(r"fwixd_ann_(?P<esm>[^_]+)_(?P<scen>historical|ssp\d{3})_(?P<mem>r\d+i\d+p\d+f\d+)_g025\.nc$")


def series(path):
    d = netCDF4.Dataset(path)
    var = [k for k in d.variables if d.variables[k].ndim == 3][0]
    t = d.variables["time"]
    years = np.array([x.year for x in netCDF4.num2date(t[:], t.units, getattr(t, "calendar", "standard"))])
    v = d.variables[var]
    a = np.ma.filled(v[:].astype("f8"), np.nan)
    dims = list(v.dimensions)
    a = np.transpose(a, [dims.index("time"), dims.index("lat"), dims.index("lon")])   # files store time last
    lat = np.asarray(d.variables["lat"][:], "f8"); lon = np.asarray(d.variables["lon"][:], "f8")
    d.close()
    return years, a, lat, lon


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--zip", required=True)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    z = zipfile.ZipFile(a.zip)
    files = collections.defaultdict(dict)                # esm -> scen -> member file (first member, r1 preferred)
    for n in sorted(z.namelist(), key=lambda x: (0 if "_r1i1p1f1_" in x else 1, x)):
        m = NAME.search(os.path.basename(n))
        if m and m["scen"] not in files[m["esm"]]:
            files[m["esm"]][m["scen"]] = n
    ratios = {f"{s}_{w}": [] for s in SCEN for w in WIN}
    grid = None
    with tempfile.TemporaryDirectory() as tmp:
        for esm, fs in sorted(files.items()):
            if "historical" not in fs or not any(s in fs for s in SCEN):
                continue
            def load(scen):
                return series(z.extract(fs[scen], tmp))
            yh, ah, lat, lon = load("historical")
            grid = grid or (lat, lon)
            base_parts = [ah[(yh >= 1995) & (yh <= 2014)]]
            for s in SCEN:
                if s not in fs:
                    continue
                ys, a_s, _, _ = load(s)
                base = np.nanmean(base_parts[0], 0)          # CMIP6 historical runs end in 2014
                for w, (y0, y1) in WIN.items():
                    sel = (ys >= y0) & (ys <= y1)
                    if not sel.any():
                        continue
                    with np.errstate(divide="ignore", invalid="ignore"):
                        r = np.where(base > 0.5, np.nanmean(a_s[sel], 0) / base, np.nan)
                    ratios[f"{s}_{w}"].append(r)
            print(f"{esm}: {', '.join(k for k in fs)}", file=sys.stderr, flush=True)
    out = {k: np.nanmedian(np.array(v), 0).astype("f4") for k, v in ratios.items() if v}
    out["n_models"] = np.array([len(ratios["ssp585_2050"])])
    out["lat"], out["lon"] = np.asarray(grid[0], "f4"), np.asarray(grid[1], "f4")
    np.savez_compressed(a.out, **out)
    print("models per layer:", {k: len(v) for k, v in ratios.items()}, file=sys.stderr)


if __name__ == "__main__":
    main()
