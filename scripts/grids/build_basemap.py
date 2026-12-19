"""Natural Earth 1:10m coast and land borders, cut into the ten-degree tiles the static maps read (c099, for c003's reader).

Source: Natural Earth 1:10m Coastline (kind 1, coast) and 1:10m Admin 0 Boundary Lines, land (kind 2, border), version 5.1.2
(13 May 2022), as the GeoJSON files ne_10m_coastline.geojson and ne_10m_admin_0_boundary_lines_land.geojson of the
natural-earth-vector repository at tag v5.1.2.
Public domain: https://www.naturalearthdata.com/about/terms-of-use/
Rules: a segment longer than 1 degree is split into equal parts of at most 1 degree; each part goes into every ten-degree tile
that the rows and columns of its two ends span; consecutive parts in one tile are one run; a vertex is kept as whole 1/2000
degrees from the tile's west and south edges; a record is int16 little-endian [kind, m, x1, y1, ..., xm, ym]; a tile is the gzip
of its records, written only when it holds one. Then the manifest, src/basemap.generated.js. Exit code 2, with nothing written,
when a file is missing, a geometry is not a line, a segment spans more than 180 degrees of longitude, a stored coordinate
leaves -2,000 to 22,000, the tiles pass 8,300,000 decoded bytes, or a gzip file passes 5 MiB (the commit guard's limit).

Usage: python build_basemap.py --raw <dir of the two GeoJSON files> --out public/basemap/ne10m --manifest src/basemap.generated.js
       python build_basemap.py --self-test
"""
import argparse
import gzip
import hashlib
import json
import math
import struct
from pathlib import Path

SOURCE = "Natural Earth 1:10m coastline and admin 0 boundary lines (land)"
VERSION = "5.1.2"
FILES = (("coast", 1, "ne_10m_coastline.geojson"), ("border", 2, "ne_10m_admin_0_boundary_lines_land.geojson"))
TILE = 10                      # degrees a side
Q = 2000                       # steps a degree: 1/2000 degree is about 56 m
MAX_M = 32767                  # vertices in one record (int16)
LOW, HIGH = -2000, 22000       # a stored coordinate: a vertex within 1 degree of its tile
MAX_DECODED = 8300000          # bytes of all tiles together, decoded (the spec's ceiling)
MAX_GZIP_FILE = 5 * 1024 * 1024    # climate_repo.py's commit guard refuses a file over this
SOURCE_BOUND = 490118          # vertices of both files, from the shapefiles' sizes at the same tag (the spec's part B)

MANIFEST_HEAD = (
    '// The coast and borders the static maps draw (c003): Natural Earth 1:10m, cut into ten-degree tiles under public/basemap/ne10m/.\n'
    '// `tiles` lists the tiles that exist, as "<row>-<column>" ("3-18"): row 0 is the band from 90 to 80 degrees north, column 0 the\n'
    '// band from 180 to 170 degrees west. Until the tiles are built the list is empty, and every map says "Coast and borders not\n'
    '// drawn". Written by scripts/grids/build_basemap.py. No host name in it.\n'
)


class Refused(Exception):
    """The input or a bound is wrong: nothing is written, and the exit code is 2."""


def tile_of(lon, lat):
    """The tile (row, column) holding a point: row 0 is 90 to 80 degrees north, column 0 is 180 to 170 degrees west."""
    return min(17, math.floor((90 - lat) / TILE)), min(35, math.floor((lon + 180) / TILE))


def tiles_spanned(a, b):
    """Every tile in the rows and columns of the two ends of a part (rule 3): a superset of the tiles the part crosses."""
    (ra, ca), (rb, cb) = tile_of(*a), tile_of(*b)
    return [(r, c) for r in range(min(ra, rb), max(ra, rb) + 1) for c in range(min(ca, cb), max(ca, cb) + 1)]


def split_segment(p, q, stats):
    """The points to add inside the segment p to q so that every part spans at most 1 degree each way (rule 2)."""
    if abs(q[0] - p[0]) > 180:
        raise Refused("a segment spans more than 180 degrees of longitude: %r to %r" % (p, q))
    longest = max(abs(q[0] - p[0]), abs(q[1] - p[1]))
    if longest <= 1:
        return []
    n = math.ceil(longest)
    stats["split"] += 1
    stats["added"] += n - 1
    return [(p[0] + (k / n) * (q[0] - p[0]), p[1] + (k / n) * (q[1] - p[1])) for k in range(1, n)]


def clean(coords, stats):
    """A line's vertices as (lon, lat) floats, a vertex equal to the one before it dropped (rule 1)."""
    pts = []
    for c in coords:
        if not isinstance(c, list) or len(c) < 2 or any(isinstance(v, bool) or not isinstance(v, (int, float)) for v in c[:2]):
            raise Refused("a vertex is not a pair of numbers: %r" % (c,))
        lon, lat = float(c[0]), float(c[1])
        if not (math.isfinite(lon) and math.isfinite(lat) and -180 <= lon <= 180 and -90 <= lat <= 90):
            raise Refused("a vertex is outside the globe: %r" % (c,))
        stats["vertices"] += 1
        if pts and pts[-1] == (lon, lat):
            continue
        pts.append((lon, lat))
    return pts


def lines_of(geometry):
    """The lines of one feature: a LineString is one, a MultiLineString one a part. Anything else is refused."""
    kind = geometry.get("type") if isinstance(geometry, dict) else None
    if kind == "LineString":
        return [geometry["coordinates"]]
    if kind == "MultiLineString":
        return list(geometry["coordinates"])
    raise Refused("a geometry is not a LineString or MultiLineString: %r" % (kind,))


def cut(layers):
    """Rules 1 to 6. `layers` is [(kind, [geometry, ...]), ...], coast first. Returns ({(row, column): [(kind, [(x, y), ...]), ...]}, stats)
    with the records of a tile in source order."""
    stats = {"features": {}, "lines": 0, "vertices": 0, "split": 0, "added": 0}
    runs_in = {}                                   # tile -> [(kind, [(lon, lat), ...])], a run listed when it starts
    for kind, geometries in layers:
        stats["features"][kind] = stats["features"].get(kind, 0) + len(geometries)
        for geometry in geometries:
            for coords in lines_of(geometry):
                stats["lines"] += 1
                pts = clean(coords, stats)
                if len(pts) < 2:
                    continue
                open_run = {}                      # tile -> the run of this line that is still being extended
                for p, q in zip(pts, pts[1:]):
                    chain = [p] + split_segment(p, q, stats) + [q]
                    for a, b in zip(chain, chain[1:]):
                        here = tiles_spanned(a, b)
                        for t in here:
                            run = open_run.get(t)
                            if run is None:
                                run = [a]
                                open_run[t] = run
                                runs_in.setdefault(t, []).append((kind, run))
                            run.append(b)
                        for t in [t for t in open_run if t not in here]:
                            del open_run[t]        # the next part is not stored there: the run ends
    cut_tiles = {}
    for (ty, tx), runs in runs_in.items():
        west, south = -180 + TILE * tx, 80 - TILE * ty
        records = []
        for kind, run in runs:
            xy = []
            for lon, lat in run:
                v = (math.floor((lon - west) * Q + 0.5), math.floor((lat - south) * Q + 0.5))
                if not (LOW <= v[0] <= HIGH and LOW <= v[1] <= HIGH):
                    raise Refused("a stored coordinate %r in tile %d-%d is outside %d to %d" % (v, ty, tx, LOW, HIGH))
                if xy and xy[-1] == v:
                    continue
                xy.append(v)
            start = 0
            while start < len(xy) - 1:             # a run of fewer than 2 vertices is dropped; a long one is cut, the pieces sharing an end
                records.append((kind, xy[start:start + MAX_M]))
                start += MAX_M - 1
        if records:
            cut_tiles[(ty, tx)] = records
    return cut_tiles, stats


def encode(records):
    """int16 little-endian [kind, m, x1, y1, ..., xm, ym] for each record."""
    values = []
    for kind, xy in records:
        values += [kind, len(xy)]
        for x, y in xy:
            values += [x, y]
    return struct.pack("<%dh" % len(values), *values)


def build(layers):
    """The tiles as decoded bytes and as gzip files, in row then column order, with the totals; refuses above the bounds."""
    cut_tiles, stats = cut(layers)
    if not cut_tiles:
        raise Refused("no tile holds a record")
    order = sorted(cut_tiles)
    decoded = {t: encode(cut_tiles[t]) for t in order}
    total = sum(len(b) for b in decoded.values())
    if total > MAX_DECODED:
        raise Refused("the tiles hold %d decoded bytes, above %d" % (total, MAX_DECODED))
    packed = {t: gzip.compress(decoded[t], compresslevel=9, mtime=0) for t in order}
    biggest = max(order, key=lambda t: len(packed[t]))
    if len(packed[biggest]) > MAX_GZIP_FILE:
        raise Refused("tile %d-%d is %d bytes gzipped, above %d" % (biggest[0], biggest[1], len(packed[biggest]), MAX_GZIP_FILE))
    return {"order": order, "decoded": decoded, "packed": packed, "stats": stats, "bytes": total, "biggest": biggest,
            "records": sum(len(cut_tiles[t]) for t in order),
            "content_sha256": hashlib.sha256(b"".join(decoded[t] for t in order)).hexdigest()}


def manifest_text(result, shas):
    ids = ["%d-%d" % t for t in result["order"]]
    rows = ["    " + ", ".join(json.dumps(i) for i in ids[n:n + 12]) + "," for n in range(0, len(ids), 12)]
    return (MANIFEST_HEAD + "export default {\n"
            + "  source: %s,\n  version: %s,\n" % (json.dumps(SOURCE), json.dumps(VERSION))
            + "  sha256: { coast: %s, border: %s },\n" % (json.dumps(shas["coast"]), json.dumps(shas["border"]))
            + "  tile: %d,\n  quantum: %d,\n" % (TILE, Q)
            + "  tiles: [\n" + "\n".join(rows) + "\n  ],\n"
            + "  bytes: %d,\n  content_sha256: %s,\n};\n" % (result["bytes"], json.dumps(result["content_sha256"])))


def write(result, shas, out_dir, manifest):
    """Deletes the *.bin files already in out_dir (and nothing else), writes the tiles, then the manifest."""
    out_dir.mkdir(parents=True, exist_ok=True)
    for old in out_dir.glob("*.bin"):
        old.unlink()
    for t in result["order"]:
        (out_dir / ("%d-%d.bin" % t)).write_bytes(result["packed"][t])
    manifest.write_bytes(manifest_text(result, shas).encode("utf-8"))


def read_layers(raw):
    """The two GeoJSON files under `raw`: [(kind, [geometry, ...])] and the SHA-256 of each file as read."""
    layers, shas = [], {}
    for name, kind, filename in FILES:
        path = Path(raw) / filename
        if not path.is_file():
            raise Refused("a file is missing: %s" % path)
        data = path.read_bytes()
        shas[name] = hashlib.sha256(data).hexdigest()
        try:
            doc = json.loads(data)
        except ValueError as e:
            raise Refused("%s is not JSON: %s" % (filename, e))
        if not isinstance(doc, dict) or doc.get("type") != "FeatureCollection" or not isinstance(doc.get("features"), list):
            raise Refused("%s is not a FeatureCollection" % filename)
        layers.append((kind, [f.get("geometry") if isinstance(f, dict) else None for f in doc["features"]]))
    return layers, shas


def summary(result, shas):
    s, f = result["stats"], result["stats"]["features"]
    gz = sum(len(b) for b in result["packed"].values())
    return ("build_basemap: features %d (coast %d, border %d), lines %d, source vertices %d (bound %d), segments split %d, points added %d, "
            "tiles %d, records %d, decoded bytes %d, gzip bytes %d, largest file %d-%d.bin %d bytes gzipped, sha256 coast %s border %s, content_sha256 %s"
            % (sum(f.values()), f.get(1, 0), f.get(2, 0), s["lines"], s["vertices"], SOURCE_BOUND, s["split"], s["added"], len(result["order"]),
               result["records"], result["bytes"], gz, result["biggest"][0], result["biggest"][1], len(result["packed"][result["biggest"]]),
               shas["coast"], shas["border"], result["content_sha256"]))


def self_test():
    """The spec's worked example (rule A), the clamps, and the rules for runs, rounding and long records, in memory."""
    def need(cond, what):
        if not cond:
            raise Refused("self-test failed: " + what)

    def line(*coords, kind=1):
        return [(kind, [{"type": "LineString", "coordinates": [list(c) for c in coords]}])]

    def flat(records):
        return [[kind, len(xy)] + [v for x, y in xy for v in (x, y)] for kind, xy in records]

    # The worked example: an illustrative coast segment from (8.5, 51.2) to (10.9, 51.8), across the edge at 10 degrees east.
    tiles, stats = cut(line((8.5, 51.2), (10.9, 51.8)))
    need(sorted(tiles) == [(3, 18), (3, 19)], "the worked example is in tiles 3-18 and 3-19, got %r" % sorted(tiles))
    need(flat(tiles[(3, 18)]) == [[1, 3, 17000, 2400, 18600, 2800, 20200, 3200]], "tile 3-18 record, got %r" % flat(tiles[(3, 18)]))
    need(flat(tiles[(3, 19)]) == [[1, 3, -1400, 2800, 200, 3200, 1800, 3600]], "tile 3-19 record, got %r" % flat(tiles[(3, 19)]))
    need(stats["split"] == 1 and stats["added"] == 2, "one segment split, two points added, got %r" % stats)
    need(len(encode(tiles[(3, 18)])) == 16, "a record of 3 vertices is 16 bytes")
    need(abs(10 + (-1400) / Q - 9.3) < 1e-9 and abs(50 + 2800 / Q - 51.4) < 1e-9, "the split point reads back exactly")
    need(struct.unpack("<8h", encode(tiles[(3, 19)])) == (1, 3, -1400, 2800, 200, 3200, 1800, 3600), "the bytes are int16 little-endian")
    # The clamps.
    need(tile_of(180, 0) == (9, 35), "(180, 0) goes to column 35, not 36")
    need(tile_of(-180, -90) == (17, 0), "(-180, -90) goes to tile 17-0, not row 18")
    need(tile_of(-180, 90) == (0, 0) and tile_of(180, -90) == (17, 35), "the other two corners of the globe")
    # A line that leaves tile 3-18 and comes back makes two records there; tile 3-19 holds it as one run.
    tiles, _ = cut(line((9.5, 51.5), (10.5, 51.5), (10.5, 51.9), (9.5, 52.3)))
    need(flat(tiles[(3, 18)]) == [[1, 2, 19000, 3000, 21000, 3000], [1, 2, 21000, 3800, 19000, 4600]], "a run ends when the next part is not in the tile, got %r" % flat(tiles[(3, 18)]))
    need(flat(tiles[(3, 19)]) == [[1, 4, -1000, 3000, 1000, 3000, 1000, 3800, -1000, 4600]], "the same line is one run in tile 3-19, got %r" % flat(tiles[(3, 19)]))
    # A repeated vertex, a line of one vertex, and a vertex that rounds onto the one before it.
    need(cut(line((4, 52), (4, 52)))[0] == {}, "a line of one distinct vertex is skipped")
    need(flat(cut(line((4.0, 52.0), (4.0001, 52.0), (4.5, 52.0), kind=2))[0][(3, 18)]) == [[2, 2, 8000, 4000, 9000, 4000]], "a vertex that rounds onto the last one is dropped")
    # A run of more than 32,767 vertices is cut into records that share their end vertex.
    zigzag = [(1 + 0.0005 * (j % 1000), 51 + 0.0005 * (j // 1000)) for j in range(40000)]
    long_run = cut(line(*zigzag))[0][(3, 18)]
    need([len(xy) for _, xy in long_run] == [32767, 7234] and long_run[0][1][-1] == long_run[1][1][0], "a run of 40,000 vertices is cut into 32,767 and 7,234 sharing one vertex")
    # What it refuses.
    for what, layers in (("a segment across 180 degrees of longitude", line((-100, 0), (100, 0))),
                         ("a vertex off the globe", line((0, 91), (1, 91))),
                         ("a polygon", [(1, [{"type": "Polygon", "coordinates": [[[0, 0], [1, 0], [1, 1], [0, 0]]]}])])):
        try:
            cut(layers)
        except Refused:
            continue
        need(False, "%s is refused" % what)
    # The gzip is the same every time, and gives the records back.
    one = build(line((8.5, 51.2), (10.9, 51.8)))
    need(one == build(line((8.5, 51.2), (10.9, 51.8))), "a second build gives the same bytes")
    need(gzip.decompress(one["packed"][(3, 18)]) == one["decoded"][(3, 18)], "a tile gunzips to its records")


def main():
    ap = argparse.ArgumentParser(description="Cut Natural Earth 1:10m coast and land borders into the static maps' ten-degree tiles.")
    ap.add_argument("--raw", help="the folder holding the two GeoJSON files")
    ap.add_argument("--out", help="the tile folder, public/basemap/ne10m")
    ap.add_argument("--manifest", help="the manifest to write, src/basemap.generated.js")
    ap.add_argument("--self-test", action="store_true", help="run the worked example and the clamps in memory, with no data")
    a = ap.parse_args()
    if not a.self_test and not (a.raw and a.out and a.manifest):
        ap.error("--raw, --out and --manifest are all needed, or --self-test")
    try:
        if a.self_test:
            self_test()
            print("self-test ok")
            return
        layers, shas = read_layers(a.raw)
        result = build(layers)
        write(result, shas, Path(a.out), Path(a.manifest))
    except Refused as e:
        ap.exit(2, "build_basemap: %s\n" % e)
    print(summary(result, shas))


if __name__ == "__main__":
    main()
