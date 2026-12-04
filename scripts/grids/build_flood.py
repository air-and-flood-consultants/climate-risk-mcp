"""Builds the 1 km flood grid the worker reads (public/grids/flood/<ty>-<tx>.bin, gzip).

Source: WRI Aqueduct Floods Hazard Maps v2 (Ward et al. 2020, CC BY 4.0), 30 arc-second GeoTIFFs from
https://aqueduct.wridata.org/AqueductFloods20/ . 1-in-100-year (1% annual chance) inundation depth:
  riverine: 1980 baseline (WATCH), and 2030 / 2050 under RCP4.5 and RCP8.5, median of the five GCMs
            (NorESM1-M, GFDL-ESM2M, HadGEM2-ES, IPSL-CM5A-LR, MIROC-ESM-CHEM);
  coastal:  baseline (no subsidence), and 2030 / 2050 under RCP4.5 and RCP8.5 with subsidence, 50th
            percentile sea level rise.
Grid: 21600 rows x 43200 cols from 90N/180W, pixel = 1/120 deg. Tiles of 240 x 240 pixels (2 deg), 10 layers,
uint8 layer-major: 0 = dry, 1-254 = depth in decimetres (254 = 25.4 m or more), 255 = sea / no data.
Tiles with no flooding in any layer are not written (index.json lists the tiles that exist).

Usage: python build_flood.py --raw <dir with the .tif files> --out <server/public/grids/flood> [--manifest <js>]
"""
import argparse, gzip, json, os, sys, time
import numpy as np
import tifffile

ROWS, COLS, TILE = 21600, 43200, 240
GCMS = ["00000NorESM1-M", "0000GFDL-ESM2M", "0000HadGEM2-ES", "00IPSL-CM5A-LR", "MIROC-ESM-CHEM"]
FUT = [("245", "rcp4p5", "2030"), ("245", "rcp4p5", "2050"), ("585", "rcp8p5", "2030"), ("585", "rcp8p5", "2050")]


def layers():
    L = [("riv_hist", ["inunriver_historical_000000000WATCH_1980_rp00100.tif"], "River flood depth, 1-in-100-year, baseline")]
    for s, rcp, y in FUT:
        L.append((f"riv_{s}_{y}", [f"inunriver_{rcp}_{g}_{y}_rp00100.tif" for g in GCMS], f"River flood depth, 1-in-100-year, {rcp} {y} (median of 5 GCMs)"))
    L.append(("coast_hist", ["inuncoast_historical_nosub_hist_rp0100_0.tif"], "Coastal flood depth, 1-in-100-year, baseline"))
    for s, rcp, y in FUT:
        L.append((f"coast_{s}_{y}", [f"inuncoast_{rcp}_wtsub_{y}_rp0100_0_perc_50.tif"], f"Coastal flood depth, 1-in-100-year, {rcp} {y} (with subsidence, median sea level rise)"))
    return L


class Strips:
    def __init__(self, path):
        self.t = tifffile.TiffFile(path)
        self.p = self.t.pages[0]
        assert self.p.shape == (ROWS, COLS), (path, self.p.shape)
        self.fh = self.t.filehandle
        self.rps = self.p.rowsperstrip if not self.p.is_tiled else None
        assert self.rps == 1, (path, "expected one row per strip")

    def rows(self, r0, n):
        out = np.empty((n, COLS), np.float32)
        for k in range(n):
            i = r0 + k
            self.fh.seek(self.p.dataoffsets[i])
            data = self.fh.read(self.p.databytecounts[i])
            arr = self.p.decode(data, i)[0]
            out[k] = np.asarray(arr, np.float32).reshape(-1)[:COLS]
        return out


def enc(depth):
    """Float metres (nan = sea) to uint8 decimetres."""
    out = np.full(depth.shape, 255, np.uint8)
    ok = np.isfinite(depth)
    d = np.where(ok, depth, 0)
    dm = np.where(d > 0.01, np.maximum(1, np.round(d * 10)), 0)
    out[ok] = np.clip(dm[ok], 0, 254).astype(np.uint8)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--manifest")
    ap.add_argument("--rows", help="only tile rows a:b (testing)")
    a = ap.parse_args()
    L = layers()
    src = {f: Strips(os.path.join(a.raw, f)) for _, fs, _ in L for f in fs}
    os.makedirs(a.out, exist_ok=True)
    written = []
    t0 = time.time()
    ty_range = range(ROWS // TILE)
    if a.rows:
        lo, hi = map(int, a.rows.split(":")); ty_range = range(lo, hi)
    for ty in ty_range:
        r0 = ty * TILE
        band = np.empty((len(L), TILE, COLS), np.uint8)
        for li, (name, files, _) in enumerate(L):
            vals = []
            for f in files:
                v = src[f].rows(r0, TILE)
                v[(v < -1) | (v > 1e6)] = np.nan          # -9999 no data
                vals.append(v)
            if len(vals) == 1:
                v = vals[0]
            else:                                   # median of the GCMs (sea is no data in all of them)
                st = np.stack(vals)
                sea = np.isnan(st).all(axis=0)
                st = np.where(np.isnan(st), 0, st)
                v = np.partition(st, len(vals) // 2, axis=0)[len(vals) // 2]
                v[sea] = np.nan
            band[li] = enc(v)
        for tx in range(COLS // TILE):
            blk = band[:, :, tx * TILE:(tx + 1) * TILE]
            wet = (blk > 0) & (blk < 255)
            if not wet.any():
                continue
            with open(os.path.join(a.out, f"{ty}-{tx}.bin"), "wb") as fh:
                fh.write(gzip.compress(np.ascontiguousarray(blk).tobytes(), 9))
            written.append(f"{ty}-{tx}")
        print(f"row {ty + 1}/{ROWS // TILE}: {len(written)} tiles, {time.time() - t0:.0f} s", file=sys.stderr, flush=True)
    # index of every tile in the folder (several --rows runs can share one folder)
    allt = sorted(f[:-4] for f in os.listdir(a.out) if f.endswith(".bin"))
    with open(os.path.join(a.out, "index.json"), "w") as fh:
        json.dump({"tiles": allt}, fh)
    man = {"grid": "flood", "rows": ROWS, "cols": COLS, "tile": TILE, "res": 1 / 120, "lat0": 90, "lon0": -180, "centred": False,
           "dtype": "uint8", "nodata": 255, "scale": 10, "unit": "m",
           "layers": [{"name": n, "label": lb} for n, _, lb in L]}
    if a.manifest:
        with open(a.manifest, "w") as fh:
            fh.write("// GENERATED by scripts/grids/build_flood.py. Do not edit.\nexport default " + json.dumps(man) + ";\n")


if __name__ == "__main__":
    main()
