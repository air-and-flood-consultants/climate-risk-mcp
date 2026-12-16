// The coast and borders the static maps draw (c003): Natural Earth 1:10m, cut into ten-degree tiles under public/basemap/ne10m/.
// `tiles` lists the tiles that exist, as "<row>-<column>" ("3-18"): row 0 is the band from 90 to 80 degrees north, column 0 the
// band from 180 to 170 degrees west. Until the tiles are built the list is empty, and every map says "Coast and borders not
// drawn". Written by hand with no tiles; the follow-up item's builder writes it again. No host name in it.
export default { source: "Natural Earth 1:10m coastline and admin 0 boundary lines (land)", version: "5.1.2", sha256: { coast: null, border: null }, tile: 10, quantum: 2000, tiles: [] };
