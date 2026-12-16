"""JRC/CEMS river flood hazard maps v2.1.2 at 3 arc seconds (about 90 m), as tiles for the Worker (built Dec 2026).

Source: JRC/CEMS global river flood hazard maps v2.1.2 (Baugh et al. 2024, European Commission, Joint Research
Centre), CC BY 4.0 (copyright.txt). Keyless, from
https://jeodpp.jrc.ec.europa.eu/ftp/jrc-opendata/CEMS-GLOFAS/flood_hazard/
Fetch the folders RP10, RP20, RP50, RP75, RP100, RP200, RP500, Permanent_WaterBodies and Spurious_Depth (or
Spurious_Depths) and the file tile_extents.geojson into one folder, and pass it as --raw. Folder and file names are matched
without regard to case. The *_reclass files are not used. The full source is 2,443 files, about 25 GB.

  python build_flood_jrc.py --raw <dir> --out <dir> --nodata-means dry|not_modelled [--sample "lat,lon;lat,lon"]
                            [--manifest <js>]

Writes <out>/<ty>-<tx>.bin: tiles of 240 x 240 cells of one global grid taken from the GeoTIFF tags, 8 layers stored
layer-major, then row, then column, uint8, gzip level 6:
  layers 0 to 6  depth at return periods 10, 20, 50, 75, 100, 200 and 500 years in decimetres. 0 is dry; 1 to 254 is
                 max(1, round(10 d)) for d > 0.01 m, clipped at 254 (25.4 m). A depth that is NaN or the file's nodata
                 value is written 0.
  layer 7        flags: +1 where the spurious-depth mask is 1 (set); +2 where the permanent-water mask is 1 (set);
                 +4 where all seven depths are nodata and --nodata-means is not_modelled.
A tile with no non-zero byte in any layer is not written; a missing tile reads dry.

The grid comes from the tags of the RP100 file of every tile in tile_extents.geojson (each file's pixel size and the
north-west corner of its outer pixel edges). A tile that spans several source tiles is merged from them: the larger depth
and the OR of the flags where two source tiles overlap. The builder stops, with a message, if the tags do not agree (see
check_grid and check_tile). Each source tile is read in blocks of rows (its internal tiles or strips), so one band of 240
rows of the nine layers is held at a time, never a whole layer.

--sample builds only the 240-cell tiles within 11 cells of the given points (for checking a few places). It still needs the
RP100 file of every tile, because they set the grid; the other eight files are read only for the tiles that are built.
--manifest writes src/grids-flood-jrc.generated.js.
"""
import argparse, glob, gzip, json, math, os, sys, time
import numpy as np
import tifffile

TILE = 240
RPS = [10, 20, 50, 75, 100, 200, 500]
VERSION = "2.1.2"
PREFIX = f"flood-jrc/v{VERSION}/"
FLAGS = {"spurious": 1, "water": 2, "no_data": 4}
RADIUS = 11                       # cells round a --sample point (rule 5's window)
TOL = 1e-12                       # degrees: pixel sizes of different tiles must agree to this
WHOLE = 0.01                      # pixels: a tile's offset in the grid must be a whole number to this
EDGE = 1.0                        # pixels: a tile's box may differ from its geojson box by this much
XY = 0.01                         # pixels: pixel width and height may differ by this much over a whole tile

DEPTH_DIRS = {rp: f"rp{rp}" for rp in RPS}
WATER_DIR = "permanent_waterbodies"
SPURIOUS_DIRS = ("spurious_depth", "spurious_depths")


# ---------------------------------------------------------------------------------------------------- one GeoTIFF
class Tif:
    """The tags of one GeoTIFF, and rows of it read in blocks (internal tiles or strips) without loading the layer."""

    def __init__(self, path):
        self.path = path
        self.t = self.p = self.fh = None
        self._open()
        self.height, self.width = int(self.p.shape[0]), int(self.p.shape[1])
        assert len(self.p.shape) == 2, (path, "expected one band", self.p.shape)
        self.dtype = self.p.dtype
        self.is_tiled = bool(self.p.is_tiled)
        self.block = (int(self.p.tilelength), int(self.p.tilewidth)) if self.is_tiled else (int(self.p.rowsperstrip), self.width)
        scale = self.tag(33550)                       # ModelPixelScale
        tie = self.tag(33922)                         # ModelTiepoint: (i, j, k, X, Y, Z)
        if scale is None or tie is None or len(tie) < 6:
            raise SystemExit(f"{path}: no ModelPixelScale or ModelTiepoint, so no grid")
        self.sx, self.sy = float(scale[0]), float(scale[1])
        ri, rj, tx, ty = float(tie[0]), float(tie[1]), float(tie[3]), float(tie[4])
        self.area = self.raster_type() != 2           # GTRasterTypeGeoKey: 1 PixelIsArea (the default), 2 PixelIsPoint
        # outer pixel edges: the tiepoint is the corner of pixel (ri, rj) when PixelIsArea, else its centre
        self.x0 = tx - ri * self.sx - (0.0 if self.area else self.sx / 2)
        self.y0 = ty + rj * self.sy + (0.0 if self.area else self.sy / 2)
        nd = self.tag(42113)                          # GDAL_NODATA
        self.nodata = None if nd is None else float(str(nd).strip().strip("\x00").strip())
        self.cache = {}                               # decoded internal tiles of one row of tiles
        self.cache_row = None
        self.close()                                  # 271 RP100 files are read for the grid: do not hold them all open

    def _open(self):
        self.t = tifffile.TiffFile(self.path)
        self.p = self.t.pages[0]
        self.fh = self.t.filehandle

    def tag(self, code):
        t = self.p.tags.get(code)
        return None if t is None else t.value

    def raster_type(self):
        keys = self.tag(34735)                        # GeoKeyDirectory: 4 header values, then (key, location, count, value)
        if keys is None:
            return 1
        keys = [int(k) for k in keys]
        for i in range(int(keys[3])):
            k = keys[4 + 4 * i: 8 + 4 * i]
            if k[0] == 1025 and k[1] == 0:            # GTRasterTypeGeoKey
                return k[3]
        return 1

    def box(self):
        """South, west, north, east of the outer pixel edges, as the manifest's cover lists them."""
        return [self.y0 - self.height * self.sy, self.x0, self.y0, self.x0 + self.width * self.sx]

    def _segment(self, index):
        if self.t is None:
            self._open()
        p = self.p
        count = p.databytecounts[index]
        if count == 0:                                # a sparse block: GDAL means nodata (or 0 where none is set)
            return None
        self.fh.seek(p.dataoffsets[index])
        seg = p.decode(self.fh.read(count), index)[0]
        return None if seg is None else np.asarray(seg)

    def rows(self, r0, r1, c0, c1):
        """Rows r0 to r1 and columns c0 to c1 of the layer, decoding only the blocks they touch."""
        out = np.empty((r1 - r0, c1 - c0), self.dtype)
        fill = 0 if self.nodata is None else self.nodata
        if self.is_tiled:
            th, tw = self.block
            across = (self.width + tw - 1) // tw
            for by in range(r0 // th, (r1 - 1) // th + 1):
                if self.cache_row != by:              # one row of tiles is kept, as the next band needs it again
                    self.cache, self.cache_row = {}, by
                for bx in range(c0 // tw, (c1 - 1) // tw + 1):
                    if bx not in self.cache:
                        seg = self._segment(by * across + bx)
                        self.cache[bx] = None if seg is None else np.squeeze(seg)
                    seg = self.cache[bx]
                    ya, yb = max(r0, by * th), min(r1, by * th + th, self.height)
                    xa, xb = max(c0, bx * tw), min(c1, bx * tw + tw, self.width)
                    if seg is None:
                        out[ya - r0:yb - r0, xa - c0:xb - c0] = fill
                    else:
                        assert seg.ndim == 2, (self.path, "unexpected block shape", seg.shape)
                        out[ya - r0:yb - r0, xa - c0:xb - c0] = seg[ya - by * th:yb - by * th, xa - bx * tw:xb - bx * tw]
        else:
            rps = self.block[0]
            for s in range(r0 // rps, (r1 - 1) // rps + 1):
                seg = self._segment(s)
                ya, yb = max(r0, s * rps), min(r1, s * rps + rps, self.height)
                if seg is None:
                    out[ya - r0:yb - r0] = fill
                else:
                    seg = seg.reshape(-1, self.width)
                    out[ya - r0:yb - r0] = seg[ya - s * rps:yb - s * rps, c0:c1]
        return out

    def close(self):
        self.cache, self.cache_row = {}, None
        if self.t is not None:
            self.t.close()
        self.t = self.p = self.fh = None


# ---------------------------------------------------------------------------------------------------- the source folder
def find_dir(raw, names):
    have = {d.lower(): d for d in os.listdir(raw) if os.path.isdir(os.path.join(raw, d))}
    for n in names:
        if n in have:
            return os.path.join(raw, have[n])
    raise SystemExit(f"--raw {raw} has no folder named {' or '.join(names)} (any case); it has {sorted(have.values())}")


def index_dir(folder):
    """{ 'id1_n70_w180': path } for the GeoTIFFs of one folder (the *_reclass files are not used)."""
    out = {}
    for f in os.listdir(folder):
        low = f.lower()
        if not low.endswith(".tif") or "reclass" in low:
            continue
        key = "_".join(low.split("_")[:3])
        if key in out:
            raise SystemExit(f"{folder}: two files for {key}: {out[key]} and {f}")
        out[key] = os.path.join(folder, f)
    return out


def read_extents(raw):
    names = {f.lower(): f for f in os.listdir(raw)}
    if "tile_extents.geojson" not in names:
        raise SystemExit(f"--raw {raw} has no tile_extents.geojson")
    with open(os.path.join(raw, names["tile_extents.geojson"])) as fh:
        gj = json.load(fh)
    tiles = []
    for f in gj["features"]:
        ring = f["geometry"]["coordinates"][0]
        xs, ys = [c[0] for c in ring], [c[1] for c in ring]
        tiles.append({"id": int(f["properties"]["id"]), "name": str(f["properties"]["name"]),
                      "gj": [min(ys), min(xs), max(ys), max(xs)]})          # south, west, north, east
    return tiles


# ---------------------------------------------------------------------------------------------------- the grid and its checks
def check_grid(tiles, res):
    """The grid's stop rules on the tags of the RP100 files: the pixel size, and each box against the geojson's."""
    sx0, sy0 = tiles[0]["tif"].sx, tiles[0]["tif"].sy
    for T in tiles:
        t = T["tif"]
        # S1 (11 December 2026): x is 1/1200 + 2.3e-12 degree and y is 1/1200 - 7.6e-16 degree in every JRC file, so x and y
        # are compared with their own value in the first tile, and with each other only over a whole tile, in pixels.
        if abs(t.sx - sx0) > TOL or abs(t.sy - sy0) > TOL:
            raise SystemExit(f"{t.path}: pixel size ({t.sx}, {t.sy}) differs from the first tile's ({sx0}, {sy0}) by more than {TOL}")
        over = abs(t.sx - t.sy) * max(t.width, t.height) / res
        if over > XY:
            raise SystemExit(f"{t.path}: pixel width and height differ by {over:.4f} pixels over the tile (limit {XY})")
        south, west, north, east = T["gj"]
        bs, bw, bn, be = t.box()
        worst = max(abs(bs - south), abs(bw - west), abs(bn - north), abs(be - east)) / res
        if worst > EDGE:
            raise SystemExit(f"{t.path}: its box is {worst:.3f} pixels from its tile_extents.geojson box (limit {EDGE})")
        T["edge"] = worst


def check_tile(T, files):
    """The nine files of one tile must agree in size and corner (rule: stop on failure)."""
    t = T["tif"]
    for key, f in files.items():
        if (f.width, f.height) != (t.width, t.height):
            raise SystemExit(f"{f.path}: size {f.width} x {f.height}, but its RP100 file is {t.width} x {t.height}")
        if max(abs(f.x0 - t.x0), abs(f.y0 - t.y0), abs(f.sx - t.sx), abs(f.sy - t.sy)) > 1e-9:
            raise SystemExit(f"{f.path}: corner or pixel size differs from its RP100 file")


# ---------------------------------------------------------------------------------------------------- encoding
def enc(depth):
    """Decimetres, as enc() of build_flood_rp.py without its 255: 0 dry; max(1, round(10 d)) for d > 0.01 m; clip 254."""
    dm = np.where(depth > 0.01, np.maximum(1, np.round(depth * 10)), 0)
    return np.clip(dm, 0, 254).astype(np.uint8)


class Counts:
    def __init__(self):
        self.part_nodata = 0        # rule 0: cells nodata at some, not all, return periods
        self.running_max = 0        # rule 1: cells whose depths fall as the return period rises
        self.overlap = 0            # cells covered by two source tiles
        self.overlap_diff = 0       # of those, cells where the two disagree
        self.mask_other = 0         # mask cells that are neither 1 nor the file's nodata
        self.nodata_all = 0         # cells nodata at all seven return periods


def encode_band(files, lr0, lr1, lc0, lc1, nodata_means, counts):
    """The 8 layers of one band of one source tile, as uint8 (8, rows, cols)."""
    rows, cols = lr1 - lr0, lc1 - lc0
    out = np.zeros((8, rows, cols), np.uint8)
    bad_n = np.zeros((rows, cols), np.int8)
    for i, rp in enumerate(RPS):
        f = files[rp]
        d = f.rows(lr0, lr1, lc0, lc1).astype(np.float32)
        bad = ~np.isfinite(d)
        if f.nodata is not None:
            bad |= d == np.float32(f.nodata)
        d[bad] = 0
        out[i] = enc(d)
        bad_n += bad
    counts.nodata_all += int((bad_n == len(RPS)).sum())
    counts.part_nodata += int(((bad_n > 0) & (bad_n < len(RPS))).sum())
    run = np.maximum.accumulate(out[:7], axis=0)
    counts.running_max += int((run != out[:7]).any(axis=0).sum())
    for flag, key in ((FLAGS["spurious"], "spurious"), (FLAGS["water"], "water")):
        f = files[key]
        m = f.rows(lr0, lr1, lc0, lc1)
        # S1 (11 December 2026): both masks hold 1 (set) or 255 (the file's nodata, not set), never 0. So a flag is set
        # where the mask is 1, and not where it is non-zero.
        out[7] |= np.where(m == 1, flag, 0).astype(np.uint8)
        other = m != 1
        if f.nodata is not None:
            other &= m != f.nodata
        counts.mask_other += int(other.sum())
    if nodata_means == "not_modelled":
        out[7] |= np.where(bad_n == len(RPS), FLAGS["no_data"], 0).astype(np.uint8)
    return out


# ---------------------------------------------------------------------------------------------------- output tiles
def tile_path(out, ty, tx):
    return os.path.join(out, f"{ty}-{tx}.bin")


def read_tile(path):
    with open(path, "rb") as fh:
        return np.frombuffer(gzip.decompress(fh.read()), np.uint8).reshape(8, TILE, TILE).copy()


def write_tile(path, buf):
    with open(path, "wb") as fh:
        fh.write(gzip.compress(np.ascontiguousarray(buf).tobytes(), 6, mtime=0))


def place(out, ty, tx, piece, ra, ca, near, T, counts):
    """Merge a block of one source tile (piece, at row ra and column ca of the output tile) into the tile on disk."""
    nr, nc = piece.shape[1], piece.shape[2]
    path = tile_path(out, ty, tx)
    have = os.path.exists(path)
    if not have and not piece.any():
        return 0
    buf = read_tile(path) if have else np.zeros((8, TILE, TILE), np.uint8)
    old = buf[:, ra:ra + nr, ca:ca + nc]
    if near:                                          # earlier source tiles that overlap this one (reading B only)
        ov = np.zeros((TILE, TILE), bool)
        for S in near:
            r0, r1 = max(ra, S["row0"] - ty * TILE), min(ra + nr, S["row0"] + S["h"] - ty * TILE)
            c0, c1 = max(ca, S["col0"] - tx * TILE), min(ca + nc, S["col0"] + S["w"] - tx * TILE)
            if r0 < r1 and c0 < c1:
                ov[r0:r1, c0:c1] = True
        ov = ov[ra:ra + nr, ca:ca + nc]
        counts.overlap += int(ov.sum())
        counts.overlap_diff += int((ov & (old != piece).any(axis=0)).sum())
    old[:7] = np.maximum(old[:7], piece[:7])
    old[7] |= piece[7]
    if not buf.any():
        return 0
    write_tile(path, buf)
    return 0 if have else 1


def sample_tiles(points, res, lat0, lon0, rows, cols):
    want = set()
    for lat, lon in points:
        lonw = ((lon + 180) % 360 + 360) % 360 - 180
        r, c = int(math.floor((lat0 - lat) / res)), int(math.floor((lonw - lon0) / res))
        for ty in range(max(0, r - RADIUS) // TILE, min(rows - 1, r + RADIUS) // TILE + 1):
            for tx in range(max(0, c - RADIUS) // TILE, min(cols - 1, c + RADIUS) // TILE + 1):
                want.add((ty, tx))
    return want


def write_manifest(path, man):
    with open(path, "w") as fh:
        fh.write("// GENERATED by scripts/grids/build_flood_jrc.py. Do not edit.\nexport default " + json.dumps(man) + ";\n")


# ---------------------------------------------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--raw", required=True, help="folder with RP10 ... RP500, Permanent_WaterBodies, Spurious_Depth(s), tile_extents.geojson")
    ap.add_argument("--out", required=True, help="folder for <ty>-<tx>.bin (must hold no .bin yet)")
    ap.add_argument("--nodata-means", required=True, choices=["dry", "not_modelled"],
                    help="what a nodata depth means on land: dry (S1 found this for v2.1.2) or not_modelled (flag 4 where all seven are nodata)")
    ap.add_argument("--sample", help='"lat,lon;lat,lon": build only the 240-cell tiles within 11 cells of these points')
    ap.add_argument("--manifest", help="write the manifest (src/grids-flood-jrc.generated.js)")
    a = ap.parse_args()

    os.makedirs(a.out, exist_ok=True)
    if glob.glob(os.path.join(a.out, "*.bin")):
        raise SystemExit(f"--out {a.out} already holds .bin tiles: tiles are merged into what is there, so start in an empty folder")
    folders = {rp: find_dir(a.raw, [DEPTH_DIRS[rp]]) for rp in RPS}
    folders["water"] = find_dir(a.raw, [WATER_DIR])
    folders["spurious"] = find_dir(a.raw, SPURIOUS_DIRS)
    index = {k: index_dir(d) for k, d in folders.items()}
    tiles = read_extents(a.raw)
    print(f"{len(tiles)} tiles in tile_extents.geojson; folders: " + ", ".join(f"{k}={os.path.basename(d)}" for k, d in folders.items()), file=sys.stderr)

    # the grid, from the RP100 tags of every tile
    missing = [f"id{T['id']}_{T['name'].lower()}" for T in tiles if f"id{T['id']}_{T['name'].lower()}" not in index[100]]
    if missing:
        raise SystemExit(f"the RP100 folder lacks {len(missing)} of {len(tiles)} tiles (for example {missing[:3]}): their tags set the grid, "
                         "so every RP100 file is needed, even with --sample")
    for T in tiles:
        T["key"] = f"id{T['id']}_{T['name'].lower()}"
        T["tif"] = Tif(index[100][T["key"]])
    res = tiles[0]["tif"].sx
    check_grid(tiles, res)
    lat0 = max(T["tif"].y0 for T in tiles)
    lon0 = min(T["tif"].x0 for T in tiles)
    for T in tiles:
        t = T["tif"]
        r, c = (lat0 - t.y0) / res, (t.x0 - lon0) / res
        if abs(r - round(r)) > WHOLE or abs(c - round(c)) > WHOLE:
            raise SystemExit(f"{t.path}: its offset in the grid ({r:.5f}, {c:.5f}) pixels is not a whole number of pixels")
        T["row0"], T["col0"], T["h"], T["w"] = int(round(r)), int(round(c)), t.height, t.width
    rows = max(T["row0"] + T["h"] for T in tiles)
    cols = max(T["col0"] + T["w"] for T in tiles)
    print(f"res {res!r}  lat0 {lat0!r}  lon0 {lon0!r}  grid {rows} rows x {cols} columns  "
          f"({math.ceil(rows / TILE)} x {math.ceil(cols / TILE)} tile positions of {TILE})", file=sys.stderr)
    print(f"RP100: dtype {sorted({str(T['tif'].dtype) for T in tiles})}, nodata {sorted({T['tif'].nodata for T in tiles}, key=str)}, "
          f"raster type {'PixelIsArea' if all(T['tif'].area for T in tiles) else 'some PixelIsPoint'}, "
          f"largest distance from the geojson box {max(T['edge'] for T in tiles):.2e} pixels", file=sys.stderr)

    man = {"grid": "flood-jrc", "version": VERSION, "rows": int(rows), "cols": int(cols), "tile": TILE, "res": res, "lat0": lat0,
           "lon0": lon0, "centred": False, "dtype": "uint8", "scale": 10, "unit": "m", "rps": RPS, "layers": 8, "flags": FLAGS,
           "nodata_means": a.nodata_means, "prefix": PREFIX, "cover": [T["tif"].box() for T in tiles]}
    if a.manifest:
        write_manifest(a.manifest, man)
        print(f"manifest written to {a.manifest}", file=sys.stderr)

    want = None
    if a.sample:
        pts = [tuple(float(v) for v in p.split(",")) for p in a.sample.split(";") if p.strip()]
        want = sample_tiles(pts, res, lat0, lon0, rows, cols)
        print(f"--sample: {len(pts)} points, {len(want)} output tiles", file=sys.stderr)

    todo = sorted(tiles, key=lambda T: (T["row0"], T["col0"]))
    if want is not None:
        todo = [T for T in todo if any(T["row0"] <= ty * TILE + TILE - 1 and ty * TILE < T["row0"] + T["h"]
                                       and T["col0"] <= tx * TILE + TILE - 1 and tx * TILE < T["col0"] + T["w"] for ty, tx in want)]
    seen = {}                                         # data type and nodata value of each folder, from the files read
    counts, done, written, t0 = Counts(), [], 0, time.time()
    for n, T in enumerate(todo):
        files = {100: T["tif"]}
        for k in (*[rp for rp in RPS if rp != 100], "water", "spurious"):
            if T["key"] not in index[k]:
                raise SystemExit(f"{folders[k]} has no file for tile {T['key']} (needed to build it)")
            files[k] = Tif(index[k][T["key"]])
        check_tile(T, files)
        for k, f in files.items():
            seen.setdefault(k, set()).add((str(f.dtype), f.nodata))
        near = [S for S in done if S["row0"] < T["row0"] + T["h"] and T["row0"] < S["row0"] + S["h"]
                and S["col0"] < T["col0"] + T["w"] and T["col0"] < S["col0"] + S["w"]]
        for ty in range(T["row0"] // TILE, (T["row0"] + T["h"] - 1) // TILE + 1):
            txs = [tx for tx in range(T["col0"] // TILE, (T["col0"] + T["w"] - 1) // TILE + 1) if want is None or (ty, tx) in want]
            if not txs:
                continue
            g0, g1 = max(ty * TILE, T["row0"]), min((ty + 1) * TILE, T["row0"] + T["h"])
            ca, cb = max(txs[0] * TILE, T["col0"]), min((txs[-1] + 1) * TILE, T["col0"] + T["w"])
            blk = encode_band(files, g0 - T["row0"], g1 - T["row0"], ca - T["col0"], cb - T["col0"], a.nodata_means, counts)
            for tx in txs:
                x0, x1 = max(tx * TILE, ca), min((tx + 1) * TILE, cb)
                written += place(a.out, ty, tx, blk[:, :, x0 - ca:x1 - ca], g0 - ty * TILE, x0 - tx * TILE, near, T, counts)
        for f in files.values():
            f.close()                                 # the RP100 file too: it is opened again when its tile is read
        done.append(T)
        print(f"tile {T['name']} ({n + 1}/{len(todo)}): {written} output tiles, {time.time() - t0:.0f} s", file=sys.stderr, flush=True)
    for T in tiles:
        T["tif"].close()

    for k in [*RPS, "water", "spurious"]:
        if k in seen:
            print(f"{k if isinstance(k, str) else f'RP{k}'}: data type and nodata value {sorted(seen[k], key=str)}")
    bins = glob.glob(os.path.join(a.out, "*.bin"))
    size = sum(os.path.getsize(p) for p in bins)
    print(f"res {res!r} lat0 {lat0!r} lon0 {lon0!r} rows {rows} cols {cols}")
    print(f"tiles written: {len(bins)}, total gzip size {size} bytes ({size / 1e6:.1f} MB)")
    print(f"rule 0, cells nodata at some but not all return periods: {counts.part_nodata}")
    print(f"rule 0, cells nodata at all seven return periods: {counts.nodata_all}"
          + (" (flag 4)" if a.nodata_means == "not_modelled" else " (read as dry, no flag)"))
    print(f"rule 1, cells whose depths fall as the return period rises (the Worker takes the running maximum): {counts.running_max}")
    print(f"overlapping cells: {counts.overlap}, of which differ: {counts.overlap_diff}")
    print(f"mask cells that are neither 1 nor the file's nodata (not flagged): {counts.mask_other}")


if __name__ == "__main__":
    main()
