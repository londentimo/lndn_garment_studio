# LNDN Garment Studio — Road suit v1.0

A new original short-sleeve road-suit mesh calibrated to the supplied Illustrator template. The application's display name is **Road suit**, not the template's internal title.

## Installation

Extract into the root of `lndn_garment_studio`. This adds a new garment directory; it does not replace the wind jacket or application code.

```
public/garments/road-suit/
  road-suit.glb
  road-suit.json
  road-suit-thumbnail.png
  road-suit-template-calibration.json
source/road-suit/
  road-suit.blend
  generate_road_suit.py
  extract_road_suit_template.py
previews/road-suit/
  road-suit-test-atlas.png
```

The Blender file and generation scripts are optional maintenance sources. The runtime only needs the four files under `public/garments/road-suit/`. The diagnostic PNG uses new guide-free labels and color blocks on geometric silhouettes. The private source SVG and actual LNDN artwork are NOT included in this archive.

## Mesh

- Connected torso/shorts shell with shared crotch bridge, shaped legs and short race-cut sleeves.
- Five hollow garment openings: collar, both sleeve cuffs, both leg hems.
- Low V front collar, integrated 3-pocket rear section and optional separate zipper/pocket seam geometry.
- 56,248 triangles including optional detail meshes. Native glTF axes: +Y up, +Z front, +X wearer left.
- `TEXCOORD_0`: panel-local UVs (regional overrides). `TEXCOORD_1`: calibrated front/back atlas (main workflow).
- Neutral printable materials with a dark lower-body/inner-fabric default. `Fabric_InnerShorts` and `Fabric_Interior` are non-print areas by default and have dark default colors. Printable exterior leg grippers and pockets use the same atlas.
- This is a visualization model, not a size-specific garment simulation or production pattern.

## Atlas integration

**Use garment-specific configuration, not the wind jacket's dimensions.** The road suit template has a different aspect ratio and title/annotation text above the figures.

| Attribute | Value |
|---|---|
| SVG viewBox | 0 0 847.38 811.42 |
| recommended atlas | 2048 × 1961 |
| front artwork bounds in SVG coordinates | [22.87926, 116.36096, 401.09320, 756.06381] |
| back artwork bounds in SVG coordinates | [452.50092, 121.44469, 817.72170, 761.14755] |
| orientation | front left, back right, origin top-left |

Read the bounds, atlas size, model bounds and material definitions from `road-suit.json`; its calibration JSON contains the geometric profiles. Reuse the existing calibrated atlas compositing pipeline and bind the texture to UV1 (`texture.channel = 1`, sRGB, `flipY = false` for standard glTF canvas textures). Use white material color on the printed exterior, rather than multiplying the artwork by base garment tint. Maintain UV0 for panel uploads and respect `projectArtwork:false` for the inside materials.

Full-template uploads should identify the two largest garment silhouettes, split each into its own crop, ignore disconnected title/annotation text, and normalize to the respective artwork rectangle. Preserve the same workflow used by separate front/back uploads. For full SVG artboard exports already in the exact coordinate system, direct atlas placement is geometrically valid, but cropping both silhouettes through the common workflow is more robust. Do not copy the wind jacket's aspect ratio or apply additional warping.

The shirt area and black shorts are part of the uploaded design. Avoid a single uniform fabric tint overwriting either region. Where possible use region-appropriate matching-color padding/bleed on uncovered atlas areas; preserve the darker inner shorts material independently. Do not erase intended light text or logos. The source template includes construction lines and chamois guides; clean print exports are preferable.

When switching garment, fit/orbit target to its own model bounds, reset or retain its own placement settings rather than using the jacket's adjustments, and update panel-artwork entries from the new region registry. In the zipper visibility control target only `Detail_Zipper*`, not the separate `Detail_Pocket*` seams.

## Verification

The editable shell has one connected component and exactly five boundary loops before thickness; the solidified shell has one connected component and no non-manifold edges. Face winding is consistent, and all 12 fabric primitives have both UV attributes with finite UV1 coordinates in [0,1]. The exported GLB contains no embedded images and was reimported into Blender and rendered from front/back/side/three-quarter using the designer's private template.

As with the wind jacket, two flat views do not uniquely define side graphics; sleeve and thigh-side continuity is approximate. Technical guide lines remain present in the supplied test artwork, and the rear pocket/shoulder shaping is a visual approximation. The artwork preview is an illustrative studio render, not a color proof. Browser integration must be tested in the existing application.
