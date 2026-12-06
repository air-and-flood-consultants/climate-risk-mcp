# Changelog

## Unreleased

### Changed: what the limits say about floods and wind (wording only)

No score, band, damage, downtime, value at risk or present value changes. Only the texts that describe the method.

- The third Limits item said the river maps leave out flood defences and that the coastal maps "assume no defences beyond
  those implicit in the global model". The code applies FLOPROS protection to both. The item now says the flood maps show
  depths without local defences and the flood scores use those depths. FLOPROS lowers only the flood damage, downtime,
  days affected and value at risk. It also says where each standard comes from, including that a coast with no recorded
  standard can take one from a recorded area within 0.75 degree (about 80 km), else none.
- Two Limits items are new. Coastal flood maps leave out waves, and today's coastal map has no land subsidence while the
  2030, 2050 and 2080 maps add modelled subsidence. Wind covers tropical cyclones only, so extratropical windstorms such
  as the European winter storms are not modelled.
- The impacts text and the coastal flooding impact text now say a coastal standard can come from the area or from within
  0.75 degree. The impacts text also loses a stray `" +` that showed between "fire." and "Disruption:".
- The text client's "Method and limits" says protection does not change the flood scores, and adds the coastal and wind
  points.
- `README.md` "Limits" says the same in shorter form: the flood scores use the mapped depths, FLOPROS lowers only damage,
  downtime and days affected, waves and today's subsidence are left out of the coastal map, and wind is tropical
  cyclones only.
- `docs/METHODOLOGY.md` sections 3, 7 and 8 follow. Section 8 is regenerated from the code.
- Tests: 11 checks added in `test/unit.mjs` for the wording. No existing check or pinned value changed.
