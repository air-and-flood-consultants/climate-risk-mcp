// c092: the JRC flood curve points are documented as the engine stands, and docs/METHODOLOGY.md section 5 quotes four figures from them.
// Comments and documentation only: no number the engine returns changes. These checks pin the figures the text quotes, so a later change
// to the curves (c093, North America at shallow depth) has to change the text too.
//
// North America at 0.1 m, after the x 0.6: the segment from 0 to 0.5 m has weight 0.2, so 0.6 x 0.443 x 0.2 = 0.05316 (homes),
// 0.6 x 0.239 x 0.2 = 0.02868 (commerce) and 0.6 x 0.323 x 0.2 = 0.03876 (industry). At 0 m every curve is 0.
import { floodDamageRatio } from "../../src/impacts.js";
import { ok } from "./check.mjs";

const near = (got, want) => Math.abs(got - want) < 1e-9;

for (const [occ, want, label] of [["res", 0.05316, "homes"], ["com", 0.02868, "commerce"], ["ind", 0.03876, "industry"]]) {
  const got = floodDamageRatio(0.1, occ, "NA");
  ok(near(got, want), `c092: North America ${label} at 0.1 m, as METHODOLOGY section 5 states: got ${got}, want ${want}`);
}
const zero = floodDamageRatio(0, "ind", "NA");
ok(zero === 0, `c092: North America industry is 0 at 0 m, as METHODOLOGY section 5 states: got ${zero}`);
