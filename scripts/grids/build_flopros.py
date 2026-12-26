"""Flood protection standards on the 0.25 degree CCKP grid, for build_clim.py --flopros (built 4 Dec 2026).

Source: FLOPROS v1, Scussolini et al. (2016), NHESS 16, 1049-1061, doi:10.5194/nhess-16-1049-2016 (CC BY 3.0),
supplement zip https://nhess.copernicus.org/articles/16/1049/2016/nhess-16-1049-2016-supplement.zip
  river:   MerL_Riv, the merged layer (design, then policy, then model), return period in years;
  coastal: the larger of DL_Max_Co and PL_Max_Co, each the top of its layer's range, where given (FLOPROS has no merged coastal layer), else 0 (none).
In every layer, an empty cell on land or sea, up to 3 cells from a value, takes the highest value among the nearest cells that have one, so a point on the coast is not left at 0.

Usage: python build_flopros.py --shp <FLOPROS_shp_V1.shp> --out <flopros.npz>
"""
import argparse
import numpy as np
import shapefile          # pyshp
import shapely
from shapely.geometry import shape

ROWS, COLS, RES = 721, 1440, 0.25


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--shp", required=True)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    r = shapefile.Reader(a.shp, encoding="latin-1")
    fields = [f[0] for f in r.fields[1:]]
    lat = 90 - np.arange(ROWS) * RES
    lon = -180 + np.arange(COLS) * RES
    riv = np.zeros((ROWS, COLS), np.float32)
    coast = np.zeros((ROWS, COLS), np.float32)
    src = np.zeros((ROWS, COLS), np.int8)          # 1 design, 2 policy, 3 model (river layer source)
    n = 0
    for i in range(len(r)):
        try:                                         # a few FLOPROS polygons are empty; skip them
            shp = r.shape(i)
            g = shape(shp.__geo_interface__)
        except Exception:
            continue
        rec = dict(zip(fields, r.record(i)))
        if g.is_empty:
            continue
        x0, y0, x1, y1 = g.bounds
        rr = np.nonzero((lat >= y0 - RES) & (lat <= y1 + RES))[0]
        cc = np.nonzero((lon >= x0 - RES) & (lon <= x1 + RES))[0]
        if not len(rr) or not len(cc):
            continue
        LON, LAT = np.meshgrid(lon[cc], lat[rr])
        inside = shapely.contains_xy(g, LON, LAT)
        if not inside.any():
            continue
        ri, ci = rr[:, None].repeat(len(cc), 1)[inside], cc[None, :].repeat(len(rr), 0)[inside]
        mer = float(rec.get("MerL_Riv") or 0)
        co = max(float(rec.get("DL_Max_Co") or 0), float(rec.get("PL_Max_Co") or 0))
        riv[ri, ci] = mer
        coast[ri, ci] = co
        if float(rec.get("DL_Max_Riv") or 0) > 0:
            src[ri, ci] = 1
        elif float(rec.get("PL_Max_Riv") or 0) > 0:
            src[ri, ci] = 2
        else:
            src[ri, ci] = 3
        n += 1
    for arr in (riv, coast, src):                    # fill empty cells, on land and at sea, one ring at a time from the highest neighbour, 3 rings out
        for _ in range(3):
            empty = arr == 0
            best = np.zeros_like(arr)
            for dr in (-1, 0, 1):
                for dc in (-1, 0, 1):
                    best = np.maximum(best, np.roll(np.roll(arr, dr, 0), dc, 1))
            arr[empty] = best[empty]
    np.savez_compressed(a.out, riv=riv, coast=coast, src=src)
    print(f"{n} polygons; river protection set on {int((riv > 0).sum())} cells, coastal on {int((coast > 0).sum())}")


if __name__ == "__main__":
    main()
