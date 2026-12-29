# Short-sleeve jersey v1.2 — artwork fidelity update

Replace the existing files under public/garments/short-sleeve-jersey/ with the files in this update. Leave other garment assets and the global artwork processor alone. ID, atlas, material names, calibration schema, front/back artwork bounds, and UV attributes are unchanged.

- The v1.1 garment silhouette and armscye shape are retained. The geometry is split only along the depth plane to create a clean front/back UV ownership boundary, without opening the fabric shell.
- Torso, side panels, pockets and hem use a shared orthographic affine projection per view. No row-based artwork resizing or separate panel warping. A small guard keeps near-silhouette coordinates in the source region, and a limited monotonic shoulder correction preserves the placement of shoulder marks.
- Sleeve artwork uses a circumferential angular mapping and blends to the shared shoulder projection. Full-view sleeve anchors include the white inner sleeve area, rather than stretching only the narrow outer patch.
- Front/back view ownership is now separated on real geometric edges. No triangles cross between the two artwork islands.
- The full template should use the existing calibrated transparent PNG pipeline (TEXCOORD_1, sRGB, flipY=false, white multiplier); no global color or silhouette warping is needed.
- The supplied design remains private and is not embedded in the model. The two independent illustrations cannot determine missing side artwork: exact matching of lettering/graphics across side seams is still not guaranteed.
- If the live app produces further artifacts, compare its composed atlas to the original uploaded PNG, then test direct atlas sampling. Do not compensate by dynamically warping the whole artwork.

Validation: single connected solid shell, no non-manifold edges, 11 fabric materials with two UV coordinate attributes; no mixed-view exterior triangles. Actual exported GLB reimported and rendered in Blender with the latest transparent artwork. No changes were made to the web app.
