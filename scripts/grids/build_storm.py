"""STORM tropical cyclone wind speeds at fixed return periods on the 0.25 degree CCKP grid, for build_clim.py --storm.

Source: Bloemendaal et al. (2020) STORM tropical cyclone wind speed return periods (doi 10.4121/12705164, CC0) and
Bloemendaal et al. (2022) STORM climate change (doi 10.4121/14510817, CC0), as the global GeoTIFF mosaics of
Zenodo record 7438145 (Russell et al.): 0.1 degree, 60N to 60S, 10-minute sustained wind speed in m/s.
  hist: the present-day ("constant") run; fut: median of the four HighResMIP models (CMCC-CM2-VHR4, CNRM-CM6-1-HR,
  EC-Earth3P-HR, HadGEM3-GC31-HM), high emissions, about mid-century.
Return periods 10, 20, 50, 100, 200, 500, 1000 years. Each 0.25 degree centre takes the 0.1 degree pixel it falls in.

Usage: python build_storm.py --raw <dir of STORM_FIXED_RETURN_PERIODS_*.tif> --out <storm.npz>
"""
import argparse, os
import numpy as np
import tifffile

RPS = [10, 20, 50, 100, 200, 500, 1000]
MODELS = ["CMCC-CM2-VHR4", "CNRM-CM6-1-HR", "EC-Earth3P-HR", "HadGEM3-GC31-HM"]
ROWS, COLS, RES = 721, 1440, 0.25


def read(raw, model, rp):
    a = tifffile.imread(os.path.join(raw, f"STORM_FIXED_RETURN_PERIODS_{model}_{rp}_YR_RP.tif")).astype("f4")
    assert a.shape == (1200, 3600), a.shape
    a[~np.isfinite(a)] = 0
    return a


def to_cckp(a):
    lat = 90 - np.arange(ROWS) * RES
    lon = -180 + np.arange(COLS) * RES
    r = np.floor((60 - lat) / 0.1).astype(int)
    c = np.floor((lon + 180) / 0.1).astype(int) % 3600
    out = np.zeros((ROWS, COLS), "f4")
    ok = (r >= 0) & (r < 1200)
    out[ok] = a[r[ok]][:, c]
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", required=True)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    hist = np.stack([to_cckp(read(a.raw, "constant", rp)) for rp in RPS])
    fut = np.stack([to_cckp(np.median(np.stack([read(a.raw, m, rp) for m in MODELS]), 0)) for rp in RPS])
    np.savez_compressed(a.out, hist=hist, fut=fut, rps=np.array(RPS))
    print("hist 100-yr max", float(hist[3].max()), "fut 100-yr max", float(fut[3].max()))


if __name__ == "__main__":
    main()
