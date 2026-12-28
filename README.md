# LNDN Garment Studio

Browser-based cycling apparel design visualization. Upload flat front and back garment illustrations and preview them on interactive 3D garment models.

This repository ships with the **wind jacket** prototype mesh. Additional garments can be added under `public/garments/` with a GLB, JSON mapping config, and thumbnail—no core code changes required beyond listing the id in `public/garments/index.json`.

## Requirements

- Node.js 20+ (22 recommended)
- npm 10+

## Setup

```bash
npm install
```

## Local development

```bash
npm run dev
```

Open the URL shown by Vite (default `http://localhost:5173/`). The dev server stays at the site root, so garment assets load from `/garments/...`.

## Build

```bash
npm run build
npm run preview
```

The production build uses `base: '/lndn_garment_studio/'`. After `npm run preview`, open `http://localhost:4173/lndn_garment_studio/`.

Typecheck only:

```bash
npm run typecheck
```

## GitHub Pages deployment

The app is configured for project Pages at `https://londentimo.github.io/lndn_garment_studio/` (`base` in `vite.config.ts`). Production builds prefix garment GLB, JSON, calibration, and thumbnail URLs with that path.

Pushes to `main` run `.github/workflows/deploy.yml`, which installs with `npm ci`, builds with `npm run build`, and deploys `dist/` with GitHub Actions. The same workflow can be started manually with **workflow_dispatch**.

In the repository **Settings → Pages**, set the source to **GitHub Actions**. Uploaded artwork stays in the browser and is not sent to a server.

Blender sources under `source/` are not part of the Vite build and are not required at runtime.

## Garment assets

Each garment lives in `public/garments/<id>/`:

| File | Purpose |
|------|---------|
| `<id>.glb` | Web 3D model |
| `<id>.json` | Mapping metadata (projection bounds, materials, regions) |
| `<id>-thumbnail.png` | Library thumbnail |

See `WIND-JACKET-README.md` for wind-jacket–specific notes.

## Workflow

1. Select a garment (only items with available assets appear).
2. Upload front and/or back artwork (PNG, JPEG, WebP, SVG). On the wind jacket, a full two-view template export is split into front and back silhouettes and processed with the same crop, background-removal, and placement pipeline as separate uploads.
3. Adjust base fabric color, placement, and optional panel overrides.
4. Inspect with camera presets; export PNG at 2048 or 4096 px.

Uploaded images stay in the browser; nothing is sent to a server.

## Known limitations

- **Template atlas mapping** is used for the calibrated wind jacket. Front and back artwork are composited into the Illustrator atlas and sampled with the mesh `TEXCOORD_1` channel. A full two-view export is extracted into those same front and back views before atlas placement. Use the Atlas control to inspect the generated texture.
- **Projection fallback** remains available for artwork that does not match the calibrated template, and for garments without a template atlas.
- **Side surfaces** still depend on the baked front/back ownership in the atlas. Graphics cannot be guaranteed to join exactly around a sleeve or body side; panel artwork remains useful for those seams.
- **Photographic references** (models wearing jackets) are not ideal inputs—use flat illustrations with transparent backgrounds when possible. Opaque photos use boundary flood-fill removal, collar-hole punching, and light-edge cleanup.
- **Panel overrides** paint a region with that region's local UVs on top of the front/back projection. Those UVs are authoring-local, so panel uploads are best for targeted fixes.
- Mapping has been checked visually on the wind jacket with local front/back illustrations. It is a visualization aid, not a production sewing or print proof.

## Private reference artwork

Do not commit proprietary design files. Test locally with your own illustrations kept outside the repository (e.g. `dev-artwork/`, which is gitignored).

## License

Prototype tooling and application code: see repository owner. Wind jacket mesh status is documented in garment JSON and `WIND-JACKET-README.md`.