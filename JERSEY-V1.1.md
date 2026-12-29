# Short-sleeve jersey v1.1 — mesh / UV refinement

Replace the existing files under public/garments/short-sleeve-jersey/ with the files in this update. Do not delete the folder, modify the road suit, wind jacket or change the artwork processor globally. The ID, atlas, material names, calibration schema, front/back artwork bounds and UV attributes are unchanged.

- Revised sleeve loft and locally faired armscye, smoother chest-to-waist profile and updated geometry bounds. Less pinching below the arms.
- Revised shoulder registration, sleeve/torso edge mapping and safe-interior sampling at outer artwork edges. The UV guard is generated offline from the original template silhouette; no RGB artwork is embedded or included.
- Use the existing transparent PNG workflow, with TEXCOORD_1 as artwork UV, flipY=false, sRGB, white fabric multiplier. No color-based removal for transparent PNGs.
- If the drawing contains printed construction/seam lines, they are still part of the uploaded image. Keep Detail_Zipper* and Detail_Pocket* optional as before.
- Front/back sleeve seam alignment is approximate; the two-view source does not describe the complete side surface.
- If severe edge streaking remains, compare the actual composed atlas against the raw PNG and run both a solid-color and direct raw-atlas test. For a transparent upload, avoid extending a dark silhouette outline across unpainted areas; keep source interior RGB/alpha intact and composite only genuine background onto the appropriate fabric color.

The mesh has one connected solid shell, and no non-manifold edges. The GLB preserves both UV channels and the 11 fabric material IDs. The reimport was rendered in Blender; not tested in the live application. The original source is maintained separately as v1.0; this is a targeted replacement.
