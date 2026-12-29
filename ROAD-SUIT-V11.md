# LNDN Garment Studio — Road suit v1.1

Drop-in refinement of the existing short-sleeve Road suit.
The mesh shape, material/region names, UV0, atlas dimensions, front/back bounds and file names are unchanged. Only the calibrated UV1 mapping has been refined. Do not change the wind jacket or the global artwork fitting logic to accommodate this update.

## What changed

- Register the front and back shirt-to-shorts sewing lines to a common physical height at the two side seams. The correction eases out toward the center of the views and away from the seam vertically. It uses fixed template landmarks, not a color classifier.
- The connected sleeve-to-torso junction now uses a shared projection at the actual mesh attachment, then eases into the existing per-region UVs. This reduces contradictory sampling and visible jumps around the raglan/underarm boundaries without trying to reconstruct unseen artwork.
- No changes to geometry or stitch/pocket detail objects.

## Install

Extract to the repository root, replacing the four files under `public/garments/road-suit/` (the thumbnail is unchanged). Replace the optional editable source under `source/road-suit/` if maintained. The preview atlas is a synthetic test with the calibrated waist seam, not user artwork. The GLB does not contain any embedded image. Keep the existing garment ID `road-suit`, UV1 / TEXCOORD_1 mapping, atlas 2048 × 1961 and UV0 panel overrides.

## Important full-template import edge case

With the user's transparent Traka artwork, the front garment's collar is separated into opaque connected components by transparency at the neckline and seams. Cropping only the two largest connected components would cut off the entire front collar and vertically misregister the design. This was reproduced by inspecting the actual uploaded PNG: the main front component begins at y=65, whereas the full front extends to y=2 (2048 × 1663 image). The disconnected pieces are legitimate artwork, not background.

Use the main silhouettes only to identify the front and back view groups. For transparent PNGs with a clean middle gap, use that gap to split into two halves, then take the union of all relevant alpha-bearing garment components in each half (including separated collars), preserving their original relative positions. If there are annotations, use calibrated expected bounds or reject ambiguity and allow manual crop, rather than dropping legitimate pieces solely by connected-component rank. Preserve the RGBA data. Align each complete view to its existing calibration rectangle. Do not rescale pieces separately, recolor artwork or remove white pixels. Full and separate-view imports should produce equivalent atlases.

## Validation

- Verified the actual exported GLB reimported into Blender and rendered from front, back, side and three-quarter views using the supplied transparent Traka design. On that input the side waist step was removed in the comparison; underarm mapping was improved but some compression remains.
- Compared canonicalized triangle corner positions, normals and UV0 of v1.0 and v1.1, identical to six decimals. Retains 56,248 triangles, same material and node names, valid finite UV1 values within [0,1], no embedded images.
- The goal is to preserve the standard template's waist sewing line, not align arbitrary differently positioned graphic stripes. Two independently drawn views cannot uniquely specify the side surfaces. Some seam discontinuities are expected, especially on sleeve graphics. The browser/app runtime and lighting were not tested.

The supplied private artwork and comparison renders are not included in the repository package.
