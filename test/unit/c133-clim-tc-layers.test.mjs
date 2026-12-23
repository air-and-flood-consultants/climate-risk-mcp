// c133: where the four IBTrACS cyclone layers sit in the climate tiles. scripts/grids/rebuild_clim_tc.py takes their places from the
// manifest, but the spec's worked example (tile 6-7, element 164 x 1600 + 933), the check c037's session runs against the rebuilt
// tiles and the layer scales all rely on them, so a change to the manifest's order or scales is caught here, not in a session.
//
// It reads the manifest only, not a tile, so it passes in GitHub's check on the live tiles as well as on a full set.
import CLIM from "../../src/grids-clim.generated.js";
import { eq } from "./check.mjs";

const at = (name) => CLIM.layers.findIndex((l) => l.name === name);
const layer = (name) => CLIM.layers[at(name)];

eq([CLIM.layers.length, CLIM.tiles], [206, 383], "the climate manifest has 206 layers and 383 tiles");
eq([CLIM.grid, CLIM.rows, CLIM.cols, CLIM.tile, CLIM.dtype, CLIM.nodata], ["clim", 721, 1440, 40, "int16", -32768], "the climate grid is 721 x 1440 in 40 x 40 int16 tiles, -32768 for no data");
eq([at("tas_hist"), layer("tas_hist")?.scale], [0, 100], "tas_hist is layer 0 with scale 100");
eq(layer("popd")?.scale, 1, "popd, which the rebuild's report reads as land or coast, is stored in people per km2");
eq(["tc34", "tc64", "tc96", "tcmax"].map(at), [164, 165, 166, 167], "tc34, tc64, tc96 and tcmax are layers 164 to 167");
eq(["tc34", "tc64", "tc96", "tcmax"].map((n) => layer(n)?.scale), [1000, 1000, 1000, 1], "tc34, tc64 and tc96 are stored in thousandths of a storm a year, tcmax in kt");
