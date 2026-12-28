# LNDN Garment Studio — wind jacket v0.3 UV correction

## Installation

This is a patch for v0.2. Extract into the root of `lndn_garment_studio` and overwrite the matching files. The jacket geometry, camera coordinate convention, material names, panel-local UV0, template viewBox and atlas rectangles are unchanged. Keep your application code and existing thumbnail. There is no need to delete the old model first; Git history preserves it.

Only the GLB and companion JSON files under `public/garments/wind-jacket/` are needed at runtime. The Blender file and UV-baking script under `source/wind-jacket/` are optional for maintenance; the latter expects the original unbaked v0.2 editable source and calibration JSON. No actual LNDN artwork is included in this archive.

## What changed

The v0.2 mapping matched source and model widths row by row. As the garment narrows at the chest/armhole, that changes the apparent size and aspect of lettering. The repeated back graphic exposed this error particularly clearly.

v0.3 preserves a single uniform affine (planar) mapping through the central front and back torso, with smoothly blended fitting restricted to the edges. Sleeve vertical mapping is now uniform, and the half-wrap sampling is monotonic rather than clamping the outermost pixels into a wide strip. There is still an approximate front/back seam on the sides.

## Viewer integration

- Retain the v0.2 calibrated two-view atlas layout, 437.1 × 280.63, and its original placement rectangles (front: [8.7001, 8.36, 198.79, 272.4], back: [232.6517, 7.88, 427.308, 271.4204]).
- Use baked `TEXCOORD_1` for the composite artwork atlas (Three.js texture.channel = 1, flipY = false, sRGB). Keep `TEXCOORD_0` for panel overrides.
- Do not apply a second projection, per-row width correction, perspective warp, or curvature compensation in JavaScript. Put the artwork in the atlas with uniform scale and translation, then render the baked UVs. Reset saved adjustments to defaults when testing.
- Fill unmapped pixels with fabric color. Use matching-color edge bleed when removing source backgrounds; do not extend strokes by repeating the nearest edge texel. Keep printed zipper versus 3D zipper toggle behavior.
- Keep existing UI, garment registry, lighting modes and PNG export unchanged.
- Bust cached GLB/JSON assets if the viewer still loads v0.2; check assetVersion = 0.3-graphic-fidelity.
- The calibration's anchor metadata is diagnostic, not instructions to apply a runtime warp.

## Validation

The exact exported GLB was reimported in Blender and rendered with the designer's original front/back artwork on UV1. The repeated rear lettering is much more consistent in width. Triangle-expanded vertex positions and UV0 values match v0.2 exactly for every primitive; all fabric primitives contain both UV sets and valid UV1 coordinates. No images are embedded in the GLB.

The preview is for UV comparison, not color matching. Browser behavior has not been verified. Sharp changes in printing around the sleeve sides are inherently ambiguous with two flat images; extra side/panel art can resolve those. Fit and seam anatomy are still approximate. A clean artwork-only export without template guide lines is preferable where possible.
