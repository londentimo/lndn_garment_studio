# LNDN Garment Studio — Wind jacket v0.2

This package refines the original Blender mesh using the supplied two-view Illustrator SVG, and adds a garment-specific, **baked template atlas**. It is an alternative to the existing global projection implementation, not just another model with the same mapping.

## Install

Extract at the root of `lndn_garment_studio`, replacing the existing wind-jacket GLB, configuration and thumbnail. The JSON adds a new `templateMapping` object while retaining the legacy projection data for fallback. The original asset version should remain available in Git history.

The source Blender file contains the calibrated export mesh, plus the hidden editable shell and studio setup. The original Illustrator SVG itself is not included in this package; use your private original. Do not commit proprietary reference artwork to a public repository.

## What's new

- Wider torso, deeper dropped rear hem and a partially open V-shaped stand collar to match the supplied front/rear illustration more closely.
- Same GLB coordinate directions: +Y up, +Z front, +X wearer left.
- Same named materials and panel assignments.
- 48,524 triangles including separate zipper details.
- Two UV sets on the fabric mesh:
  - **TEXCOORD_0**: existing panel-local mapping (panel uploads).
  - **TEXCOORD_1**: new calibrated two-view atlas (front/back artwork).
- Front and rear UV ownership is baked into the mesh faces, with no view-dependent dual-projection blend or duplicated logos.
- Material-specific source cross-sections are derived from the exact template path outlines and matched to the physical projected model cross-sections. Collar, torso, sleeves and cuffs are calibrated separately.

## Template atlas

The supplied source SVG viewBox is 437.1 × 280.63. Front is on the left of the artboard, back on the right. Source coordinates below use an origin at the top-left (SVG convention).

| View | X min | Y min | X max | Y max |
|---|---:|---:|---:|---:|
| Front | 8.7001 | 8.36 | 198.79 | 272.4 |
| Back | 232.6517 | 7.88 | 427.3080 | 271.4204 |

These are measured full-illustration silhouette bounds in SVG coordinates, not arbitrary screenshot bounds. The front drawing includes the visible interior rear hem; the calibrated front exterior torso stops at the actual front hem. The included calibration JSON contains source landmark coordinates, exact panel path references, and row-width profiles. It also documents model-height anchors used to bake the second UV set.

### Recommended Illustrator export

Best: export both views together at the original SVG artboard ratio, with transparent background and no altered crop or canvas bounds. This can be used as the atlas directly after rasterization.

Alternatively, export each view as a transparent PNG using the exact garment silhouette crop. Align each cropped image into its corresponding atlas rectangle above. If an image contains whitespace, identify the garment bounds before placement, or provide a manual adjustment. Do not silently stretch a random crop to a fixed rectangle.

If possible, export print art only rather than the manufacturer's template seam/zipper linework. The mesh contains a real 3D zipper and opening; source guide lines can otherwise remain visible as printed markings.

## Integration instructions for Cursor/Grok

1. Read the updated `wind-jacket.json` and `wind-jacket-template-calibration.json`. Keep the old projection mode as a fallback while testing the new mapping mode.
2. Create a canvas atlas with the original 437.1:280.63 aspect ratio (e.g. 2048 × 1315, or higher where supported).
3. Fill it using the automatically detected/manual base fabric color. Then composite the user's alpha-prepared artwork over the respective source rectangles. The separate-upload workflow remains supported. Optional: accept a single full-artboard export and fit it directly to the atlas canvas.
4. Bind the resulting color texture to the **second UV channel** on fabric exterior materials. Consult the installed Three.js version for texture channel selection; current Three.js materials commonly expose `texture.channel = 1` for `TEXCOORD_1`. Set the appropriate sRGB color space and glTF UV texture orientation (`flipY = false` for the canvas atlas used with the exported glTF UVs). Verify with the supplied asymmetric test atlas. Interior and zipper detail materials must not receive the artwork atlas.
5. For exterior materials using the atlas, use neutral white material color so the texture is not multiplied by an unrelated tint. The regular physically based shading should still apply in Studio mode. Tint interior/unmapped surfaces to the selected base color.
6. Apply artwork fine-tuning by adjusting each image's transform in the atlas canvas before compositing, rather than recalculating UVs or scaling the entire 3D model.
7. For optional panel override images, use the existing material-local TEXCOORD_0 on that specific material as before.
8. Test front, back, both sleeves, side and 3/4 views. With the provided `test-atlas.png`, wearer's left sleeve is orange, right sleeve green, and the respective FRONT/BACK labels must read correctly. Verify no axis or UV flip.
9. Keep the fixed calibrated template as a reusable profile; user-overrides affect the input placement, not the baked UV coordinates.

## Verification and limitations

The model was exported, parsed to confirm two UV attributes on every fabric primitive, and the original asymmetric fixture was rendered onto the calibrated geometry. The sample intentionally shows contrasting sleeves and side graphics so orientation and seams can be inspected. Front and back views are not production fabric patterns, so graphics cannot be guaranteed to join exactly around a sleeve or body side; dedicated panel artwork remains useful. Transparent boundaries should be filled with matching base fabric color, and a small source-edge bleed may help prevent fine fringes. The model's seam anatomy is still approximate.

The supplied Illustrator coordinates are central to this calibration. If you use a different template or a different artboard crop, it needs separate calibration or placement adjustment. Browser-side integration has not been performed here; it remains a Cursor implementation task.

Final check: the exact exported GLB was reimported into Blender (fabric mesh 45,520 triangles, two UV layers), and rendered in all four camera views with the asymmetric atlas applied to its second UV set. The test image is a diagnostic artwork, not an actual LNDN design.
