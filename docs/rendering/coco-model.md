# Coco model assets

The repository owns the generated public fallback assets. `public/models/coco.glb` and `public/models/coco-low.glb` contain 68,304 and 22,268 coat triangles respectively. They share a joint hierarchy and positional convention. The model uses metres, +Y up and +Z forward. The head, body, limbs and tapered tail form a continuous surface. The eyes, muzzle details and paw pads are attached at runtime, with facial surfaces fitted to the rest-pose coat.

## Regenerate

```powershell
python -m pip install numpy scikit-image
python scripts/coco/build-model.py
```

The generator samples blended volumes, extracts an indexed surface, calculates normal direction, bakes asymmetric vertex colors and exports four normalized weights per vertex. Cylindrical UVs support procedural surface detail. The GLBs, procedural color maps, facial meshes and accessories are original project work. The project distributes no third-party cat models or textures.

## Private override

Keep the originals and custom assets beneath the ignored `assets-private/` directory. For a local-only preview, set `VITE_PRIVATE_COCO_URL` in an ignored `.env.local` to a local HTTP URL and choose **Private** in Coco settings. A production build with this setting embeds the URL. Keep such builds private. Missing, invalid or incompatible private assets resolve to the bundled fallback. The expected GLB includes a skinned mesh named `Coat` and the same named bones, scale and rest coordinates as the public model. The procedural accessories use these coordinates.

The public model approximates a tuxedo coat. The reference photos show a distinct chin spot and chest patch, a black face and back, and both dark and mixed-color pads. The exact paw identities, hidden side markings and photo-grade likeness remain open. Any custom sculpt or image-derived asset stays local until approved for publication.
