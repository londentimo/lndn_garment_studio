# LNDN Garment Studio — Short-sleeve jersey v1.0

Original dedicated jersey mesh calibrated to the supplied Illustrator jersey.svg template. Add this garment alongside the wind jacket and road suit; do not replace either.

## Installation

Extract the ZIP into the existing repository root. Runtime files go under:

```
public/garments/short-sleeve-jersey/
  short-sleeve-jersey.glb
  short-sleeve-jersey.json
  short-sleeve-jersey-thumbnail.png
  short-sleeve-jersey-template-calibration.json
```

Source files under `source/short-sleeve-jersey/` are optional for maintenance. The synthetic UV test in `previews/short-sleeve-jersey/` is a new artwork test, not the private designer artwork. The supplied SVG is **not** bundled. The mesh contains no embedded artwork images.

## Model and artwork

- ID: `short-sleeve-jersey`; label: Short-sleeve jersey; category: Jerseys.
- Fitted connected shell, aero-length raglan sleeves, rounded low collar, short front hem, dropped rear hem and three rear pockets represented by integrated rear fabric plus separate optional detail geometry.
- 4 garment openings; single connected manifold solidified fabric shell. 49,512 total triangles.
- glTF axes +Y up, +Z front, +X wearer-left; physical height approximately 0.66 m.
- `TEXCOORD_0` is panel-local, `TEXCOORD_1` is the main calibrated artwork atlas. Match existing road suit/wind jacket pipeline.
- Atlas: 2048 × 1218 px, viewBox [0, 0, 512.36, 304.72]; read calibrated front/back bounds from the garment JSON, not from either other garment.
- Preserve full alpha bounds on transparent artwork (including detached collar shapes and strokes); use gap-based splitting plus complete view union. Full template / separate views should use the same normalized atlas composition.
- Use texture.channel=1, sRGB, flipY=false for glTF canvas textures, and white material multiplier on printable regions. No global recolor, artwork color removal or dynamic silhouette warp.
- Use technical jersey knit for the default exterior, including side panels, cuffs, pockets and hem. Regional changes should use existing material registry. Interior is non-printable. Fabric microtexture must have independent coordinates.
- If print already includes zipper/pocket linework, selectively hide Detail_Zipper* and Detail_Pocket* overlays; keep both groups separately controllable to prevent duplicate lines.
- Maintain local placement controls and auto fit/orbit target to each garment's own bounds.

The upper shoulder logos were tested with the supplied art; local UV registration preserves more of the edge placement. Exact correspondence around sleeves, underarms, top-facing shoulders and front/back side seams remains approximate because two views cannot determine the missing side surfaces.

## Verification

The editable shell had one connected component and exactly four boundary loops before thickness; the solidified mesh had one connected component, no boundary loops, and no non-manifold edges. Every exterior fabric primitive has two texture coordinate attributes with valid finite UV1 values in [0,1]. The exported GLB was reimported into Blender and rendered from front/back/side/three-quarter using the supplied artwork. The current web app and its fabric presets were not tested. Fit and material volume are visual approximations, not production sewing patterns or physical drape simulation.
