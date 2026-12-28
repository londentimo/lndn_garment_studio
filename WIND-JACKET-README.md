# Garment Studio — Wind jacket v0.1

This is an original, neutral cycling wind-jacket mesh generated in Blender 4.3.2, based on the designer's supplied front and back illustrations. It is an initial visualization asset, not a manufacturer-accurate sewing pattern or a physically simulated garment.

## Copy these assets to your repository

The archive follows the recommended project layout. Extract it into an empty repository or copy the folders into your existing repository.

- `public/garments/wind-jacket/wind-jacket.glb`: Web-ready, embedded, glTF 2.0 binary, with 48,524 triangles including zipper details (about 1.2 MB). No external textures or dependencies, lights or camera.
- `public/garments/wind-jacket/wind-jacket.json`: Custom Garment Studio mapping metadata. This is a proposed application schema; it is not Three.js-specific executable code.
- `public/garments/wind-jacket/wind-jacket-thumbnail.png`: Garment chooser thumbnail.
- `source/wind-jacket/wind-jacket.blend`: Editable higher-resolution original model with separate studio-preview collection.
- `source/wind-jacket/generate_wind_jacket.py`: Blender Python generator. Regenerate with `blender -b --python generate_wind_jacket.py -- /absolute/output/folder`. Set `GARMENT_SKIP_PREVIEWS=1` to skip renders.
- `previews/`: Neutral front, rear, side and three-quarter images, plus an independent render of the web GLB after reimport.

## Geometry

- Connected torso and sleeves, genuinely three-dimensional shell with open neck, two cuffs, and dropped rear hem.
- Fitted torso, long tapered sleeves, upright collar, tonal cuffs/hem.
- Separate zipper tape, coil, slider and pull objects, optionally hidden if the illustration already includes those details.
- Base Blender shell is editable and retains subdivision and solidify modifiers. The GLB has evaluated fabric thickness and one subdivision level.
- Real-world units are meters, but dimensions approximate the illustrated shape rather than a specific size.

## Three.js integration

Use GLTFLoader to load the GLB and center/frame it from its bounding box. Respect the bundler base URL for GitHub Pages rather than relying on a leading slash.

Coordinate system in the exported GLB:

| Axis | Direction |
|---|---|
| +Y | Up |
| +Z | Front |
| -Z | Back |
| +X | Wearer's left |
| -X | Wearer's right |

Cameras: front from +Z looking to -Z; back from -Z looking to +Z. On the front image the horizontal axis is +X; on the back image it is -X. Both image vertical axes point down from the model's max Y to min Y. The metadata includes model bounds.

Material names are stable, and the mesh has a named Blender UV layer (exported as TEXCOORD_0). The UVs are material-local/cylindrical panel coordinates; they are not a production-ready unified illustration atlas. Apply silhouette-aware front/back projection across all appropriate fabric materials, and use panel UVs or separate mapping for optional sleeve/side overrides. The JSON is a starting point for projection calibration; front/back illustration mapping and alignment UI still need to be implemented.

Materials:
- Fabric_Torso
- Fabric_WearerLeftSleeve / Fabric_WearerRightSleeve
- Fabric_Collar
- Fabric_WearerLeftCuff / Fabric_WearerRightCuff
- Fabric_Hem
- Fabric_WearerLeftSidePanel / Fabric_WearerRightSidePanel
- Fabric_Interior (do not project exterior artwork)
- Detail_ZipperTape / Detail_ZipperCoil / Detail_ZipperPull (unprinted details)

Use the original artwork with alpha-aware background removal and calibration. The raw images are not included in this archive. Illustrations may not exactly match the model silhouette; preserve original proportions, allow adjustment, and use the detected base color for unmapped or hidden surfaces. Avoid blending typography across seam regions.

## Verification

The Blender source was rendered from front, side, rear and three-quarter views. The final GLB was parsed to check format, material names and UV attributes, and reimported into Blender and rendered. The original fabric shell has expected boundary loops for garment openings and no inconsistent internal edge winding. Browser-side image projection and real-world fit have not been tested or implemented.
