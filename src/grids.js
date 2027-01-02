// Reads the hazard grids bundled as static assets (public/grids/*). Each tile is a gzip of a layer-major
// array (see scripts/grids/build_*.py). A Reader caches tiles for one request, so a portfolio that clusters
// in one region reads each tile once.
import CLIM from "./grids-clim.generated.js";
import FLOOD from "./grids-flood.generated.js";
import FLOOD_JRC from "./grids-flood-jrc.generated.js";

export const GRIDS = { clim: CLIM, flood: FLOOD, "flood-jrc": FLOOD_JRC };

async function gunzip(buf) {
  const ds = new DecompressionStream("gzip");
  const out = await new Response(new Blob([buf]).stream().pipeThrough(ds)).arrayBuffer();
  return out;
}

// Tiles kept per request (least recently used dropped first): a flood tile is about 2.4 MB unpacked, a climate tile
// about 0.6 MB, a 90 m river tile 0.46 MB (8 layers of 240 x 240 bytes), and a Worker has 128 MB, so a worldwide
// portfolio must not hold every tile it touches. A static map's box touches at most 2 rows and 4 columns of basemap tiles (8).
const MAX_TILES = { flood: 16, clim: 40, "flood-jrc": 24, basemap: 8 };
const kindOf = (key) => key.slice(0, key.indexOf("/"));            // "clim", "flood", "flood-jrc" or "basemap"

const hex = async (bytes) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");
const nothing = () => {};

export class Reader {
  // fingerprint: keep what dataRead() needs, the SHA-256 of every hazard tile file read (c330). Off for the map routes.
  constructor(env, origin, { fingerprint = false } = {}) {
    this.env = env;
    this.origin = origin || "https://assets.local";
    this.tiles = new Map();
    this.reads = fingerprint ? [] : null;      // one wait for each tile read started; each settles to nothing, never to a tile
    this.prints = fingerprint ? [] : null;     // one { name, hash } for each file whose bytes arrived, or null where that failed
  }

  started(read) {
    this.reads?.push(read.then(nothing, nothing));
  }

  // The file's bytes as received, still compressed. A failure is caught where the fingerprint starts, so that it never
  // stops a screening: the result then has no data code.
  print(name, bytes) {
    this.prints?.push(hex(bytes).then((hash) => ({ name, hash }), () => null));
  }

  // The tile files read so far (c330): { code, files }. files: a line for each, its SHA-256, two spaces and its name, in name
  // order; code: the first 8 characters of the SHA-256 of those lines. It waits for every read started, whether it succeeds
  // or fails (the 90 m tiles of a window may still be arriving after one has failed), then for every fingerprint. null where
  // no file was read or any fingerprint failed.
  async dataRead() {
    await Promise.all(this.reads || []);
    const prints = await Promise.all(this.prints || []);
    if (!prints.length || prints.includes(null)) return null;
    const order = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
    const sorted = prints.sort((p, q) => order(p.name, q.name) || order(p.hash, q.hash));
    const files = [...new Set(sorted.map((p) => `${p.hash}  ${p.name}`))];
    try {
      const whole = await hex(new TextEncoder().encode(files.map((line) => `${line}\n`).join("")));
      return { code: whole.slice(0, 8), files };
    } catch {
      return null;
    }
  }

  remember(key, p) {
    this.tiles.set(key, p);
    const kind = kindOf(key);
    const mine = [...this.tiles.keys()].filter((k) => kindOf(k) === kind);
    if (mine.length > MAX_TILES[kind]) this.tiles.delete(mine[0]);   // Map keeps insertion order: the oldest goes
  }

  recall(key) {
    if (!this.tiles.has(key)) return null;
    const p = this.tiles.get(key);
    this.tiles.delete(key); this.tiles.set(key, p);                  // move to the newest end
    return p;
  }

  async tile(gridName, ty, tx) {
    const key = `${gridName}/${ty}-${tx}`;
    const hit = this.recall(key);
    if (hit) return hit;
    const p = (async () => {
      const g = GRIDS[gridName];
      if (!this.env?.ASSETS) throw new Error("ASSETS binding missing");
      const r = await this.env.ASSETS.fetch(new Request(`${this.origin}/grids/${key}.bin`));
      if (r.status === 404) return null; // no tile: open sea (clim) or no flooding mapped (flood)
      if (!r.ok) throw new Error(`grid tile ${key}: HTTP ${r.status}`);
      const ct = r.headers.get("content-type") || "";
      if (/text\/html/.test(ct)) return null; // a not-found page served instead of the tile
      const bytes = await r.arrayBuffer();
      this.print(`${key}.bin`, bytes);
      const raw = await gunzip(bytes);
      const n = g.tile * g.tile * g.layers.length;
      const arr = g.dtype === "int16" ? new Int16Array(raw) : new Uint8Array(raw);
      if (arr.length !== n) throw new Error(`grid tile ${key}: ${arr.length} values, expected ${n}`);
      return arr;
    })();
    this.started(p);
    this.remember(key, p);
    return p;
  }

  // A tile of the static maps' coast and borders (public/basemap/ne10m/<row>-<column>.bin, ten degrees square): the gunzipped
  // int16 records [kind, m, x1, y1, ..., xm, ym] as an Int16Array (maprender.js reads them). null where there is no tile (a 404, or
  // a not-found page served instead); any other failure throws.
  async basemapTile(ty, tx) {
    const key = `basemap/ne10m/${ty}-${tx}`;
    const hit = this.recall(key);
    if (hit) return hit;
    const p = (async () => {
      if (!this.env?.ASSETS) throw new Error("ASSETS binding missing");
      const r = await this.env.ASSETS.fetch(new Request(`${this.origin}/${key}.bin`));
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`basemap tile ${key}: HTTP ${r.status}`);
      if (/text\/html/.test(r.headers.get("content-type") || "")) return null;
      return new Int16Array(await gunzip(await r.arrayBuffer()));
    })();
    this.remember(key, p);
    return p;
  }

  // Row and column of the cell holding (lat, lon) in a grid.
  static cell(g, lat, lon) {
    const lonW = ((((lon + 180) % 360) + 360) % 360) - 180;
    let r, c;
    if (g.centred) {
      r = Math.round((g.lat0 - lat) / g.res);
      c = Math.round((lonW - g.lon0) / g.res);
    } else {
      r = Math.floor((g.lat0 - lat) / g.res);
      c = Math.floor((lonW - g.lon0) / g.res);
    }
    r = Math.max(0, Math.min(g.rows - 1, r));
    c = ((c % g.cols) + g.cols) % g.cols;
    return { r, c };
  }

  // All layers at one cell: { name: value | null } (values unscaled for int16 grids, metres for flood).
  async at(gridName, r, c) {
    const g = GRIDS[gridName];
    const ty = Math.floor(r / g.tile), tx = Math.floor(c / g.tile);
    const arr = await this.tile(gridName, ty, tx);
    const out = {};
    const k = (r - ty * g.tile) * g.tile + (c - tx * g.tile);
    const per = g.tile * g.tile;
    g.layers.forEach((L, i) => {
      if (!arr) { out[L.name] = gridName === "flood" ? 0 : null; return; }
      const v = arr[i * per + k];
      if (v === g.nodata) out[L.name] = null;
      else out[L.name] = gridName === "flood" ? v / g.scale : v / (L.scale || 1);
    });
    return out;
  }

  async point(gridName, lat, lon) {
    const { r, c } = Reader.cell(GRIDS[gridName], lat, lon);
    return this.at(gridName, r, c);
  }

  // ---- flood (v2): river ("r") and coastal ("c") tiles, 7 layers x len(rps) return periods each, uint8 decimetres
  async floodTile(fam, ty, tx) {
    const key = `flood/${fam}/${ty}-${tx}`;
    const hit = this.recall(key);
    if (hit) return hit;
    const g = GRIDS.flood;
    const p = (async () => {
      if (!this.env?.ASSETS) throw new Error("ASSETS binding missing");
      const r = await this.env.ASSETS.fetch(new Request(`${this.origin}/grids/${key}.bin`));
      if (r.status === 404) return null;                 // no flooding mapped in this 2 degree square
      if (!r.ok) throw new Error(`grid tile ${key}: HTTP ${r.status}`);
      if (/text\/html/.test(r.headers.get("content-type") || "")) return null;
      const bytes = await r.arrayBuffer();
      this.print(`${key}.bin`, bytes);
      const arr = new Uint8Array(await gunzip(bytes));
      const n = g.tile * g.tile * g.layers.length * g.rps.length;
      if (arr.length !== n) throw new Error(`grid tile ${key}: ${arr.length} values, expected ${n}`);
      return arr;
    })();
    this.started(p);
    this.remember(key, p);
    return p;
  }

  // Depths (metres) at every return period for every layer of one family at one cell: { hist: [..], "45_2030": [..] }.
  // null where the flood model has sea or no data.
  async floodAt(fam, r, c) {
    const g = GRIDS.flood;
    const ty = Math.floor(r / g.tile), tx = Math.floor(c / g.tile);
    const arr = await this.floodTile(fam, ty, tx);
    const k = (r - ty * g.tile) * g.tile + (c - tx * g.tile);
    const per = g.tile * g.tile, nr = g.rps.length;
    const out = {};
    g.layers.forEach((name, li) => {
      out[name] = g.rps.map((_, ri) => {
        if (!arr) return 0;
        const v = arr[(li * nr + ri) * per + k];
        return v === g.nodata ? null : v / g.scale;
      });
    });
    return out;
  }

  // The curves a point is scored on: the river curves of the asset's own square, and the coastal curves that coastReading makes
  // from the nine squares round it (c283). Rows past a pole are not asked for; columns wrap at the antimeridian.
  async floodPoint(lat, lon) {
    const g = GRIDS.flood;
    const { r, c } = Reader.cell(g, lat, lon);
    const nine = [-1, 0, 1].flatMap((dr) => [-1, 0, 1].map((dc) =>
      r + dr < 0 || r + dr >= g.rows ? null : this.floodAt("c", r + dr, (c + dc + g.cols) % g.cols)));
    const [riv, coast] = await Promise.all([this.floodAt("r", r, c), Promise.all(nine)]);
    return { r: riv, c: coastReading(coast) };
  }

  // Highest 1-in-100-year depth of each layer within `radius` cells (radius 1 = 3 x 3 cells, about 2.5 km across),
  // keyed riv_<layer> and coast_<layer> as the scores use them.
  async floodAround(lat, lon, radius) {
    const g = GRIDS.flood;
    const i100 = g.rps.indexOf(100), nr = g.rps.length, per = g.tile * g.tile;
    const { r, c } = Reader.cell(g, lat, lon);
    const max = {};
    for (const name of g.layers) { max[`riv_${name}`] = 0; max[`coast_${name}`] = 0; }
    const cells = [];
    const need = new Set();
    for (let dr = -radius; dr <= radius; dr++) {
      const rr = r + dr;
      if (rr < 0 || rr >= g.rows) continue;
      for (let dc = -radius; dc <= radius; dc++) {
        const cc = (c + dc + g.cols) % g.cols;
        const ty = Math.floor(rr / g.tile), tx = Math.floor(cc / g.tile);
        cells.push([ty, tx, (rr - ty * g.tile) * g.tile + (cc - tx * g.tile)]);
        need.add(`${ty}-${tx}`);
      }
    }
    const tiles = {};
    await Promise.all([...need].map(async (k) => {
      const [ty, tx] = k.split("-").map(Number);
      tiles[k] = { r: await this.floodTile("r", ty, tx), c: await this.floodTile("c", ty, tx) };
    }));
    g.layers.forEach((name, li) => {
      const off = (li * nr + i100) * per;
      for (const fam of ["r", "c"]) {
        const key = fam === "r" ? `riv_${name}` : `coast_${name}`;
        let m = 0;
        for (const [ty, tx, k] of cells) {
          const arr = tiles[`${ty}-${tx}`][fam];
          if (!arr) continue;
          const v = arr[off + k];
          if (v !== g.nodata && v > m) m = v;
        }
        max[key] = m / g.scale;
      }
    });
    return max;
  }

  // The (2 half + 1) x (2 half + 1) window of 0.25 degree climate cells round (lat, lon): climWindowGeometry plus `cells`, an
  // array of n x n objects laid out row, then column, each as `at` builds one ({ name: value | null }). A row past a pole is
  // null, columns wrap at the antimeridian, and a missing tile (open sea) gives a cell whose values are all null, as `at` does.
  async climWindow(lat, lon, half) {
    const g = GRIDS.clim;
    const geo = climWindowGeometry(lat, lon, half);
    const { r0, c0, n } = geo;
    const rowOk = (rr) => rr >= 0 && rr < g.rows;
    const colOf = (j) => (((c0 + j) % g.cols) + g.cols) % g.cols;
    const need = new Set();
    for (let i = 0; i < n; i++) {
      if (!rowOk(r0 + i)) continue;
      for (let j = 0; j < n; j++) need.add(`${Math.floor((r0 + i) / g.tile)}-${Math.floor(colOf(j) / g.tile)}`);
    }
    await Promise.all([...need].map((k) => { const [ty, tx] = k.split("-").map(Number); return this.tile("clim", ty, tx); }));
    const cells = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) cells.push(rowOk(r0 + i) ? await this.at("clim", r0 + i, colOf(j)) : null);
    return { ...geo, cells };
  }

  // The 1-in-100-year depth bytes (decimetres: 0 dry, 1 to 254 depth, 255 sea or no data) of the (2 half + 1) x (2 half + 1)
  // flood cells round (lat, lon), for all 7 layers, river and coastal: floodWindowGeometry plus `layers`, `river` and
  // `coastal`, each a Uint8Array laid out layer, then row, then column. It reads the tiles as floodAround does: rows past
  // the poles are 255, columns wrap at the antimeridian, and a missing tile is dry (0), as floodAt reads it.
  async floodWindow(lat, lon, half) {
    const g = GRIDS.flood;
    const geo = floodWindowGeometry(lat, lon, half);
    const { r0, c0, n } = geo;
    const i100 = g.rps.indexOf(100), nr = g.rps.length, per = g.tile * g.tile, nl = g.layers.length;
    const rowOk = (rr) => rr >= 0 && rr < g.rows;
    const colOf = (j) => (((c0 + j) % g.cols) + g.cols) % g.cols;
    const need = new Set();
    for (let i = 0; i < n; i++) {
      if (!rowOk(r0 + i)) continue;
      for (let j = 0; j < n; j++) need.add(`${Math.floor((r0 + i) / g.tile)}-${Math.floor(colOf(j) / g.tile)}`);
    }
    const tiles = {};
    await Promise.all([...need].map(async (k) => {
      const [ty, tx] = k.split("-").map(Number);
      tiles[k] = { r: await this.floodTile("r", ty, tx), c: await this.floodTile("c", ty, tx) };
    }));
    const river = new Uint8Array(nl * n * n).fill(g.nodata), coastal = new Uint8Array(nl * n * n).fill(g.nodata);
    for (let i = 0; i < n; i++) {
      const rr = r0 + i;
      if (!rowOk(rr)) continue;
      const ty = Math.floor(rr / g.tile);
      for (let j = 0; j < n; j++) {
        const cc = colOf(j), tx = Math.floor(cc / g.tile), t = tiles[`${ty}-${tx}`];
        const k = (rr - ty * g.tile) * g.tile + (cc - tx * g.tile);
        for (let li = 0; li < nl; li++) {
          const at = li * n * n + i * n + j, off = (li * nr + i100) * per + k;
          river[at] = t.r ? t.r[off] : 0;
          coastal[at] = t.c ? t.c[off] : 0;
        }
      }
    }
    return { ...geo, layers: g.layers.slice(), river, coastal };
  }

  // ---- JRC/CEMS river flood maps at 90 m: tiles of 240 x 240 cells in the R2 bucket bound as FLOOD_JRC (built by
  // scripts/grids/build_flood_jrc.py). Each holds 8 layers, layer-major, uint8: the depth at the 7 JRC return periods in
  // decimetres (0 dry), then the flag byte (1 spurious depth area, 2 permanent water, 4 not modelled). A missing tile is dry.
  async jrcTile(ty, tx) {
    const key = `flood-jrc/${ty}-${tx}`;
    const hit = this.recall(key);
    if (hit) return hit;
    const g = GRIDS["flood-jrc"];
    const p = (async () => {
      const name = `${g.prefix}${ty}-${tx}.bin`;                 // the R2 key, which the data code names too
      const o = await this.env.FLOOD_JRC.get(name);
      if (!o) return null;                                       // no tile: nothing flooded in this 240-cell square
      const bytes = await o.arrayBuffer();
      this.print(name, bytes);
      const arr = new Uint8Array(await gunzip(bytes));
      const n = g.tile * g.tile * g.layers;
      if (arr.length !== n) throw new Error(`grid tile ${key}: ${arr.length} values, expected ${n}`);
      return arr;
    })();
    this.started(p);
    this.remember(key, p);
    return p;
  }

  // Row and column of the 90 m cell holding (lat, lon), or null outside the grid. There is no wrap at the antimeridian:
  // the mosaic stops at its last column.
  static jrcCell(lat, lon) {
    const g = GRIDS["flood-jrc"];
    const lonW = ((((lon + 180) % 360) + 360) % 360) - 180;
    const r = Math.floor((g.lat0 - lat) / g.res), c = Math.floor((lonW - g.lon0) / g.res);
    return r >= 0 && r < g.rows && c >= 0 && c < g.cols ? { r, c } : null;
  }

  // True when the FLOOD_JRC binding exists and (lat, lon) lies in one of the source tiles' boxes (the manifest's cover).
  jrcAvailable(lat, lon) {
    if (!this.env?.FLOOD_JRC) return false;
    const lonW = ((((lon + 180) % 360) + 360) % 360) - 180;
    return GRIDS["flood-jrc"].cover.some(([s, w, n, e]) => lat > s && lat <= n && lonW >= w && lonW < e);
  }

  // The 90 m cell holding (lat, lon) and every cell within `radius` rows and columns of it that exists, as
  // { r, c, cells: [{ dr, dc, d, f }] }: d holds the 7 depth bytes, f the flag byte. The cell is null (and cells empty)
  // outside the grid. It reads the tiles the cells touch.
  async jrcCells(lat, lon, radius) {
    const g = GRIDS["flood-jrc"];
    const at = Reader.jrcCell(lat, lon);
    if (!at) return { r: null, c: null, cells: [] };
    const { r, c } = at;
    const r0 = Math.max(0, r - radius), r1 = Math.min(g.rows - 1, r + radius);
    const c0 = Math.max(0, c - radius), c1 = Math.min(g.cols - 1, c + radius);
    const tiles = new Map(), jobs = [];
    for (let ty = Math.floor(r0 / g.tile); ty <= Math.floor(r1 / g.tile); ty++) {
      for (let tx = Math.floor(c0 / g.tile); tx <= Math.floor(c1 / g.tile); tx++) {
        jobs.push(this.jrcTile(ty, tx).then((arr) => tiles.set(`${ty}-${tx}`, arr)));
      }
    }
    await Promise.all(jobs);
    const per = g.tile * g.tile, nd = g.rps.length, cells = [];
    for (let rr = r0; rr <= r1; rr++) {
      const ty = Math.floor(rr / g.tile);
      for (let cc = c0; cc <= c1; cc++) {
        const tx = Math.floor(cc / g.tile), arr = tiles.get(`${ty}-${tx}`);
        const k = (rr - ty * g.tile) * g.tile + (cc - tx * g.tile);
        const d = new Array(nd).fill(0);
        let f = 0;
        if (arr) { for (let i = 0; i < nd; i++) d[i] = arr[i * per + k]; f = arr[nd * per + k]; }
        cells.push({ dr: rr - r, dc: cc - c, d, f });
      }
    }
    return { r, c, cells };
  }
}

// The coastal curves read at a point, from the squares round it (c283). nine: floodAt's reading of each square of the 3 x 3,
// row by row from the north-west, so nine[4] is the asset's own; null for a row past a pole. Pure.
//
// Where the asset's own square is wet at 1 in 100, the depth is the mean of the squares of the nine that are wet at 1 in 100.
// The squares are picked once for a pathway (today, then 2030, 2050 and 2080 of one RCP), on the first of those maps where
// the own square is wet, and kept on the later ones, so that a later map never reads differently only because the squares
// changed. On the maps before it, and where the own square is never wet, the reading is the own square's. A mean is rounded
// to 0.1 m, as the tiles are. A square with no value at a return period counts as 0 there, and where the own square has no
// value a mean of 0 stays no value.
export function coastReading(nine) {
  const g = GRIDS.flood, i100 = g.rps.indexOf(100), own = nine[4];
  const wet = (square, name) => square != null && square[name][i100] > 0;     // no value (null) is not wet
  const mean = (squares, name) => own[name].map((mine, i) => {
    const sum = squares.reduce((total, square) => total + Math.round((square[name][i] ?? 0) * g.scale), 0);   // whole decimetres
    const depth = Math.round(sum / squares.length) / g.scale;
    return mine == null && depth === 0 ? null : depth;
  });
  const out = {};
  for (const rcp of ["45", "85"]) {
    let squares = null;
    for (const name of ["hist", ...g.layers.filter((layer) => layer.startsWith(`${rcp}_`))]) {
      if (!squares && wet(own, name)) squares = nine.filter((square) => wet(square, name));
      out[name] = squares ? mean(squares, name) : own[name];
    }
  }
  return out;
}

// Where the (2 half + 1) x (2 half + 1) window of flood cells round (lat, lon) sits: the asset's cell (r, c), the window's
// first row r0 and column c0, its width n in cells, and its north-west corner in degrees. The corner is not wrapped at the
// antimeridian, so a window across 180 degrees stays continuous. Pure: the Worker and the card place every square from this.
export function floodWindowGeometry(lat, lon, half) {
  const g = GRIDS.flood;
  const { r, c } = Reader.cell(g, lat, lon);
  const r0 = r - half, c0 = c - half;
  return { r, c, r0, c0, n: 2 * half + 1, res: g.res, north: g.lat0 - r0 * g.res, west: g.lon0 + c0 * g.res };
}

// The same for the climate grid, whose cells are centred on the grid points: the window's corners sit half a cell out from the
// centres of its first row and column, so square (i, j) of the window is the cell (r0 + i, c0 + j) and holds its centre.
// `r` and `c` are the asset's cell (Reader.cell), the cell the scores read. The corner is not wrapped at the antimeridian.
export function climWindowGeometry(lat, lon, half) {
  const g = GRIDS.clim;
  const { r, c } = Reader.cell(g, lat, lon);
  const r0 = r - half, c0 = c - half;
  return { r, c, r0, c0, n: 2 * half + 1, res: g.res, rows: g.rows, cols: g.cols, north: g.lat0 - (r0 - 0.5) * g.res, west: g.lon0 + (c0 - 0.5) * g.res };
}
