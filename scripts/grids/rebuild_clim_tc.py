"""Rewrites the four tropical cyclone layers (tc34, tc64, tc96, tcmax) of a folder of climate tiles from one named IBTrACS file. c133.

The cyclone score reads these four layers of public/grids/clim. build_clim.py makes them from IBTrACS.since1980.v04r01.nc, a file
NCEI replaces three times a week, so the tiles of one build cannot be rebuilt from "the" file later. This script runs
build_clim.ibtracs(), unchanged, on a file whose SHA-256 it is given, and writes a new folder of tiles in which only those four
layers can differ from the tiles it reads: a tile with no changed value is copied byte for byte, and in a rewritten tile the other
layers are read back and checked value for value. It never writes the manifest and never writes into the folder it reads.

In the report, land is 1 where the cell has a population figure (popd): land or coast. tas_hist cannot tell the two apart, as it
has a value over sea too.

The file (NOAA NCEI, public domain; Gahtan et al. 2024, doi:10.25921/82ty-9e16):
  https://www.ncei.noaa.gov/data/international-best-track-archive-for-climate-stewardship-ibtracs/v04r01/access/netcdf/

Usage: python -B -I scripts/grids/rebuild_clim_tc.py --raw <dir holding ibtracs/IBTrACS.since1980.v04r01.nc>
       --clim-in <folder of tiles to read> --manifest <src/grids-clim.generated.js> --out <new, empty folder>
       --expect-sha256 <64 hex> [--expect-counts tc34=N,tc64=N,tc96=N,tcmax=N] --report <tsv>

Exit 0 when done. Exit 2 with one line on stderr at any refusal. A refusal before the tiles are written leaves nothing behind;
one at a read-back (after tiles are written) leaves --out incomplete: delete it and stop.
"""
import argparse, datetime, gzip, hashlib, json, os, re, shutil, sys, zlib

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))     # python -I leaves the script's own folder off sys.path
import numpy as np
import build_clim

ROWS, COLS, TILE, RES = build_clim.ROWS, build_clim.COLS, build_clim.TILE, build_clim.RES
NODATA = -32768
NAMES = ["tc34", "tc64", "tc96", "tcmax"]
SCALES = {"tas_hist": 100, "popd": 1, "tc34": 1000, "tc64": 1000, "tc96": 1000, "tcmax": 1}
NC = os.path.join("ibtracs", "IBTrACS.since1980.v04r01.nc")
TILE_FILE = re.compile(r"(\d+)-(\d+)\.bin")
HEADER = ["lat", "lon", "r", "c", "layer", "shipped", "new", "tile", "land"] + [f"{n}_old" for n in NAMES] + [f"{n}_new" for n in NAMES]


def refuse(why):
    print(f"refused: {why}", file=sys.stderr)
    sys.exit(2)


def inside(path, folder):
    path, folder = os.path.realpath(path), os.path.realpath(folder)
    return os.path.commonpath([path, folder]) == folder


def sha256_of(path):
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def read_manifest(path):
    """The JSON of src/grids-clim.generated.js: what follows 'export default ', without the final ';'."""
    try:
        with open(path, encoding="utf-8") as fh:
            text = fh.read()
    except OSError as e:
        refuse(f"cannot read the manifest {path} ({e.strerror})")
    head, sep, body = text.partition("export default ")
    body = body.rstrip()
    if not sep or not body.endswith(";"):
        refuse("the manifest is not 'export default <json>;'")
    try:
        man = json.loads(body[:-1])
    except ValueError:
        refuse("the manifest's JSON does not parse")
    for key, want in [("grid", "clim"), ("rows", ROWS), ("cols", COLS), ("tile", TILE), ("dtype", "int16"), ("nodata", NODATA)]:
        if man.get(key) != want:
            refuse(f"the manifest has {key} {man.get(key)!r}, not {want!r}")
    layers = man.get("layers")
    if not isinstance(layers, list) or not isinstance(man.get("tiles"), int):
        refuse("the manifest has no layers or no tile count")
    idx = {l["name"]: i for i, l in enumerate(layers)}
    scale = {l["name"]: l["scale"] for l in layers}
    for name, want in SCALES.items():
        if name not in idx:
            refuse(f"the manifest has no layer {name}")
        if scale[name] != want:
            refuse(f"the manifest gives {name} scale {scale[name]}, not {want}")
    return man, len(layers), idx


def parse_counts(text):
    got = {}
    for part in text.split(","):
        name, eq, n = part.partition("=")
        if not eq or name not in NAMES or name in got or not n.isdigit():
            refuse(f"--expect-counts must read tc34=N,tc64=N,tc96=N,tcmax=N, not {text!r}")
        got[name] = int(n)
    if sorted(got) != sorted(NAMES):
        refuse(f"--expect-counts must give all four layers, not {text!r}")
    return got


def unpack(path, L):
    """A tile as an int16 array of shape (layers, TILE, TILE), read only."""
    try:
        with open(path, "rb") as fh:
            raw = gzip.decompress(fh.read())
    except (OSError, EOFError, zlib.error) as e:
        refuse(f"{os.path.basename(path)} does not unpack ({e})")
    a = np.frombuffer(raw, "<i2")
    if a.size != L * TILE * TILE:
        refuse(f"{os.path.basename(path)} holds {a.size} values, not {L * TILE * TILE}")
    return a.reshape(L, TILE, TILE)


def window(name):
    """(row start, column start, rows in the grid, columns in the grid) of a tile file."""
    ty, tx = (int(g) for g in TILE_FILE.fullmatch(name).groups())
    r0, c0 = ty * TILE, tx * TILE
    nr, nc = min(TILE, ROWS - r0), min(TILE, COLS - c0)
    if nr <= 0 or nc <= 0:
        refuse(f"{name} lies outside the grid")
    return r0, c0, nr, nc


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--raw", required=True, help="folder that holds ibtracs/IBTrACS.since1980.v04r01.nc")
    ap.add_argument("--clim-in", required=True, help="folder of tiles to read; never written")
    ap.add_argument("--manifest", required=True, help="src/grids-clim.generated.js; read, never written")
    ap.add_argument("--out", required=True, help="folder to make; must not exist or be empty")
    ap.add_argument("--expect-sha256", required=True, help="SHA-256 the IBTrACS file must have")
    ap.add_argument("--expect-counts", help="changed values per layer that must come out: tc34=N,tc64=N,tc96=N,tcmax=N")
    ap.add_argument("--report", required=True, help="tsv with one row for each changed value")
    a = ap.parse_args()

    # 2. The file and its hash.
    path = os.path.join(a.raw, NC)
    if not os.path.isfile(path):
        refuse(f"no file at {path}")
    st = os.stat(path)
    digest = sha256_of(path)
    modified = datetime.datetime.fromtimestamp(st.st_mtime, datetime.timezone.utc).strftime("%Y-%m-%d")
    print(f"{path}: {st.st_size} bytes, modified {modified}, SHA-256 {digest}")
    want = a.expect_sha256.lower()
    if not re.fullmatch(r"[0-9a-f]{64}", want):
        refuse("--expect-sha256 is not 64 hex characters")
    if digest != want:
        refuse(f"the file's SHA-256 is {digest}, not the expected {want}")

    # 3. The manifest.
    man, L, idx = read_manifest(a.manifest)
    expect = parse_counts(a.expect_counts) if a.expect_counts else None

    # 4. Where things go.
    if not os.path.isdir(a.clim_in):
        refuse(f"--clim-in {a.clim_in} is not a folder")
    if os.path.realpath(a.out) == os.path.realpath(a.clim_in):
        refuse("--out is the folder --clim-in reads")
    if inside(a.out, a.clim_in):
        refuse("--out is inside the folder --clim-in reads")
    if os.path.exists(a.out) and (not os.path.isdir(a.out) or os.listdir(a.out)):
        refuse(f"--out {a.out} exists and is not an empty folder")
    if inside(a.report, a.clim_in) or inside(a.report, a.out):
        refuse("--report would be written into a tile folder")
    files = sorted(os.listdir(a.clim_in))
    for fn in files:
        if not TILE_FILE.fullmatch(fn) or not os.path.isfile(os.path.join(a.clim_in, fn)):
            refuse(f"{fn} in --clim-in is not a tile file <ty>-<tx>.bin")
        window(fn)
    if len(files) != man["tiles"]:
        refuse(f"--clim-in holds {len(files)} tiles, the manifest says {man['tiles']}")

    # 5. The four layers from the file, stored as build_clim.py main() stores them (lines 360 to 363).
    rates, vmax = build_clim.ibtracs(a.raw)
    data = {"tc34": rates[34], "tc64": rates[64], "tc96": rates[96], "tcmax": vmax}
    new = {}
    for name in NAMES:
        v = data[name] * SCALES[name]
        ok = np.isfinite(v)
        q = np.full((ROWS, COLS), NODATA, np.int16)
        q[ok] = np.clip(np.round(v[ok]), -32767, 32767).astype(np.int16)
        new[name] = q

    # 6. Pass 1, no writing: every tile against the new layers.
    rows, touched, counts = [], set(), {n: 0 for n in NAMES}
    for fn in files:
        r0, c0, nr, nc = window(fn)
        t = unpack(os.path.join(a.clim_in, fn), L)
        for name in NAMES:
            old = t[idx[name], :nr, :nc]
            for i, j in np.argwhere(old != new[name][r0:r0 + nr, c0:c0 + nc]):
                r, c = r0 + int(i), c0 + int(j)
                counts[name] += 1
                touched.add(fn)
                rows.append({
                    "layer": name, "r": r, "c": c, "shipped": int(old[i, j]), "new": int(new[name][r, c]), "tile": fn[:-4],
                    "land": int(t[idx["popd"], i, j] != NODATA),
                    "old": [int(t[idx[m], i, j]) for m in NAMES], "now": [int(new[m][r, c]) for m in NAMES]})
    if expect is not None and counts != expect:
        refuse(f"changed values per layer are {counts}, not the expected {expect}")

    # 7. Pass 2: make --out. A tile with no changed value is copied as it was.
    os.makedirs(a.out, exist_ok=True)
    cyc = [idx[n] for n in NAMES]
    others = [i for i in range(L) if i not in cyc]
    rewritten = copied = 0
    for fn in files:
        src, dst = os.path.join(a.clim_in, fn), os.path.join(a.out, fn)
        if fn not in touched:
            shutil.copyfile(src, dst)
            copied += 1
            continue
        r0, c0, nr, nc = window(fn)
        old = unpack(src, L)
        t = old.copy()
        for name in NAMES:
            t[idx[name], :nr, :nc] = new[name][r0:r0 + nr, c0:c0 + nc]
        with open(dst, "wb") as fh:
            fh.write(gzip.compress(t.astype("<i2").tobytes(), compresslevel=9, mtime=0))
        back = unpack(dst, L)
        if not np.array_equal(back, t):
            refuse(f"{fn} read back is not what was meant to be written; delete {a.out}")
        if not np.array_equal(back[others], old[others]):
            refuse(f"{fn} read back differs from the old tile in a layer other than the four; delete {a.out}")
        rewritten += 1

    # 8. The report.
    rows.sort(key=lambda x: (idx[x["layer"]], x["r"], x["c"]))
    os.makedirs(os.path.dirname(os.path.abspath(a.report)), exist_ok=True)
    with open(a.report, "w") as fh:
        fh.write("\t".join(HEADER) + "\n")
        for x in rows:
            cells = [90 - x["r"] * RES, -180 + x["c"] * RES, x["r"], x["c"], x["layer"], x["shipped"], x["new"], x["tile"], x["land"]]
            fh.write("\t".join(str(v) for v in cells + x["old"] + x["now"]) + "\n")

    # 9. One line.
    cells = {(x["r"], x["c"]): x["land"] for x in rows}
    print(f"tiles read {len(files)}, rewritten {rewritten}, copied {copied}; changed values "
          + ", ".join(f"{n} {counts[n]}" for n in NAMES)
          + f"; changed cells {len(cells)}; land cells {sum(cells.values())}")


if __name__ == "__main__":
    main()
