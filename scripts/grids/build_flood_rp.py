"""v2 flood grids: inundation depth at several return periods, for expected annual damage (built 4 Dec 2026).

Source: WRI Aqueduct Floods Hazard Maps v2 (Ward et al. 2020, CC BY 4.0), 30 arc-second GeoTIFFs from
https://aqueduct.wridata.org/AqueductFloods20/ .
  river:   1980 baseline (WATCH) and 2030 / 2050 / 2080 under RCP4.5 and RCP8.5, median of the five GCMs;
  coastal: baseline (no subsidence) and 2030 / 2050 / 2080 under RCP4.5 and RCP8.5 with subsidence, 50th percentile.
Aqueduct has no RCP2.6 run; the worker uses RCP4.5 for SSP1-2.6 / RCP2.6 and says so.

Two steps, so the Mac never holds more than one return period of source files (about 3 GB):

  python build_flood_rp.py rp --rp 10 --raw <dir> --work <dir> [--rows a:b] [--download] [--delete]
      builds <work>/rp<N>/<ty>-<tx>.bin: 2 deg tiles (240 x 240 px), 14 layers (7 river, 7 coastal), uint8
      decimetres (0 dry, 1-254 depth, 255 sea / no data), gzip. Tiles dry in every layer are not written.
  python build_flood_rp.py merge --work <dir> --out <server/public/grids/flood> --manifest <js>
      writes <out>/r/<ty>-<tx>.bin (river) and <out>/c/<ty>-<tx>.bin (coastal): 7 layers x len(RPS) return
      periods, layer-major then return period, uint8 as above, gzip; plus index.json.
"""
import argparse, gzip, json, os, subprocess, sys, time
import numpy as np
import tifffile

ROWS, COLS, TILE = 21600, 43200, 240
RPS = [2, 5, 10, 25, 100, 1000]
GCMS = ["00000NorESM1-M", "0000GFDL-ESM2M", "0000HadGEM2-ES", "00IPSL-CM5A-LR", "MIROC-ESM-CHEM"]
FUT = [("45", "rcp4p5", "2030"), ("45", "rcp4p5", "2050"), ("45", "rcp4p5", "2080"),
       ("85", "rcp8p5", "2030"), ("85", "rcp8p5", "2050"), ("85", "rcp8p5", "2080")]
BASE = "https://aqueduct.wridata.org/AqueductFloods20/"
NAMES = ["hist"] + [f"{s}_{y}" for s, _, y in FUT]          # 7 layers per family


def files(rp):
    """(family, layer name, [source files]) for one return period."""
    L = [("r", "hist", [f"inunriver_historical_000000000WATCH_1980_rp{rp:05d}.tif"])]
    L += [("r", f"{s}_{y}", [f"inunriver_{rcp}_{g}_{y}_rp{rp:05d}.tif" for g in GCMS]) for s, rcp, y in FUT]
    L += [("c", "hist", [f"inuncoast_historical_nosub_hist_rp{rp:04d}_0.tif"])]
    L += [("c", f"{s}_{y}", [f"inuncoast_{rcp}_wtsub_{y}_rp{rp:04d}_0_perc_50.tif"]) for s, rcp, y in FUT]
    return L


class Strips:
    """Reads rows of a one-row-per-strip GeoTIFF without loading the whole file (same as build_flood.py)."""
    def __init__(self, path):
        self.t = tifffile.TiffFile(path)
        self.p = self.t.pages[0]
        assert self.p.shape == (ROWS, COLS), (path, self.p.shape)
        self.fh = self.t.filehandle
        assert (self.p.rowsperstrip if not self.p.is_tiled else None) == 1, (path, "expected one row per strip")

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
    out = np.full(depth.shape, 255, np.uint8)
    ok = np.isfinite(depth)
    d = np.where(ok, depth, 0)
    dm = np.where(d > 0.01, np.maximum(1, np.round(d * 10)), 0)
    out[ok] = np.clip(dm[ok], 0, 254).astype(np.uint8)
    return out


def download(raw, names):
    os.makedirs(raw, exist_ok=True)
    for f in names:
        p = os.path.join(raw, f)
        if os.path.exists(p) and os.path.getsize(p) > 1_000_000:
            continue
        for attempt in range(4):
            r = subprocess.run(["curl", "-sf", "--retry", "3", "-o", p + ".part", BASE + f])
            if r.returncode == 0:
                os.replace(p + ".part", p)
                print(f"got {f}", file=sys.stderr, flush=True)
                break
            time.sleep(5)
        else:
            raise SystemExit(f"download failed: {f}")


def cmd_rp(a):
    L = files(a.rp)
    names = sorted({f for _, _, fs in L for f in fs})
    if a.download or a.download_only:
        download(a.raw, names)
    if a.download_only:
        return
    src = {f: Strips(os.path.join(a.raw, f)) for f in names}
    out = os.path.join(a.work, f"rp{a.rp}")
    os.makedirs(out, exist_ok=True)
    lo, hi = (map(int, a.rows.split(":")) if a.rows else (0, ROWS // TILE))
    t0 = time.time()
    n = 0
    for ty in range(lo, hi):
        r0 = ty * TILE
        band = np.empty((len(L), TILE, COLS), np.uint8)
        for li, (_, _, fs) in enumerate(L):
            vals = []
            for f in fs:
                v = src[f].rows(r0, TILE)
                v[(v < -1) | (v > 1e6)] = np.nan
                vals.append(v)
            if len(vals) == 1:
                v = vals[0]
            else:
                st = np.stack(vals)
                sea = np.isnan(st).all(axis=0)
                st = np.where(np.isnan(st), 0, st)
                v = np.partition(st, len(vals) // 2, axis=0)[len(vals) // 2]
                v[sea] = np.nan
            band[li] = enc(v)
        for tx in range(COLS // TILE):
            blk = band[:, :, tx * TILE:(tx + 1) * TILE]
            if not ((blk > 0) & (blk < 255)).any():
                continue
            with open(os.path.join(out, f"{ty}-{tx}.bin"), "wb") as fh:
                fh.write(gzip.compress(np.ascontiguousarray(blk).tobytes(), 6))
            n += 1
        print(f"rp{a.rp} row {ty + 1}/{ROWS // TILE}: {n} tiles, {time.time() - t0:.0f} s", file=sys.stderr, flush=True)
    if a.delete:
        for f in names:
            try:
                os.remove(os.path.join(a.raw, f))
            except FileNotFoundError:
                pass


def cmd_merge(a):
    have = {}
    for rp in RPS:                       # a return period not built yet (no .done marker) is treated as dry, with a warning
        d = os.path.join(a.work, f"rp{rp}")
        if not os.path.exists(os.path.join(a.work, f"rp{rp}.done")):
            print(f"WARNING: rp{rp} not built; treated as dry (interim merge)", file=sys.stderr)
            have[rp] = set()
        else:
            have[rp] = set(f[:-4] for f in os.listdir(d) if f.endswith(".bin"))
    tiles = sorted(set().union(*have.values()))
    if a.part:                                       # i/n: this process takes every n-th tile (run n of them in parallel)
        i, n = map(int, a.part.split("/"))
        tiles = tiles[i::n]
    for fam in ("r", "c"):
        os.makedirs(os.path.join(a.out, fam), exist_ok=True)
    idx = {"r": [], "c": []}
    for t in tiles:
        stacks = {}
        sea = None
        for rp in RPS:
            if t in have[rp]:
                with open(os.path.join(a.work, f"rp{rp}", t + ".bin"), "rb") as fh:
                    arr = np.frombuffer(gzip.decompress(fh.read()), np.uint8).reshape(14, TILE, TILE)
                stacks[rp] = arr
                s = arr == 255
                sea = s if sea is None else (sea | s)
        for fam, sl in (("r", slice(0, 7)), ("c", slice(7, 14))):
            out = np.zeros((7, len(RPS), TILE, TILE), np.uint8)
            for k, rp in enumerate(RPS):
                if rp in stacks:
                    out[:, k] = stacks[rp][sl]
                else:                                       # dry at this return period: keep the sea mask
                    out[:, k][sea[sl]] = 255
            if not ((out > 0) & (out < 255)).any():
                continue
            with open(os.path.join(a.out, fam, t + ".bin"), "wb") as fh:
                fh.write(gzip.compress(np.ascontiguousarray(out).tobytes(), 6))
            idx[fam].append(t)
    if a.part:
        print(f"part {a.part}: {len(tiles)} positions", file=sys.stderr)
        return
    write_index(a)
    write_manifest(a)


def write_index(a):
    idx = {fam: sorted(f[:-4] for f in os.listdir(os.path.join(a.out, fam)) if f.endswith(".bin")) for fam in ("r", "c")}
    with open(os.path.join(a.out, "index.json"), "w") as fh:
        json.dump(idx, fh)
    write_manifest(a)
    print(f"index: river {len(idx['r'])}, coastal {len(idx['c'])}")


def write_manifest(a):
    man = {"grid": "flood", "rows": ROWS, "cols": COLS, "tile": TILE, "res": 1 / 120, "lat0": 90, "lon0": -180,
           "centred": False, "dtype": "uint8", "nodata": 255, "scale": 10, "unit": "m", "rps": RPS, "layers": NAMES,
           "families": {"r": "river", "c": "coastal"},
           "order": "layer-major, then return period, then row, then column"}
    if a.manifest:
        with open(a.manifest, "w") as fh:
            fh.write("// GENERATED by scripts/grids/build_flood_rp.py merge. Do not edit.\nexport default " + json.dumps(man) + ";\n")



def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("rp")
    p.add_argument("--rp", type=int, required=True, choices=RPS)
    p.add_argument("--raw", required=True)
    p.add_argument("--work", required=True)
    p.add_argument("--rows")
    p.add_argument("--download", action="store_true")
    p.add_argument("--download-only", action="store_true")
    p.add_argument("--delete", action="store_true")
    m = sub.add_parser("merge")
    m.add_argument("--work", required=True)
    m.add_argument("--out", required=True)
    m.add_argument("--manifest")
    m.add_argument("--part", help="i/n: merge every n-th tile position (for parallel runs); then run --index-only")
    m.add_argument("--index-only", action="store_true", help="write index.json and the manifest from the tiles on disk")
    a = ap.parse_args()
    if a.cmd == "merge" and a.index_only:
        write_index(a)
        return
    {"rp": cmd_rp, "merge": cmd_merge}[a.cmd](a)


if __name__ == "__main__":
    main()
