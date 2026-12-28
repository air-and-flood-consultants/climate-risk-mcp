// c093: AFC keeps North American flood damage at 0 at 0 m by choice, and docs/METHODOLOGY.md section 5 says why. No number the
// engine returns changes. These checks pin that there is no damage step at the wet edge, and the figure the text quotes at 0.3 m.
//
// After the x 0.6, on the segment from 0 to 0.5 m: 0.6 x 0.443 x d / 0.5. At d = 0.015164 m (the 1-in-2 depth of a 90 m cell
// that is wet at 0.1 m from the 1-in-10 year) that is 0.00806118, and at 0.3 m it is 0.15948 (15.9%).
import { floodDamageRatio } from "../../src/impacts.js";
import { ok } from "./check.mjs";

const near = (a, b, tol, msg) => ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, want ${b}`);

near(floodDamageRatio(0.015164, "res", "NA"), 0.00806118, 1e-6, "c093: North America has no damage step under 0.1 m, as METHODOLOGY section 5 states");
near(floodDamageRatio(0.3, "res", "NA"), 0.15948, 1e-6, "c093: North America homes at 0.3 m, as METHODOLOGY section 5 states");
