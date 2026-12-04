# Foliage rendering

## Geometry and surface finish

Wood uses one indexed mesh. Its tapered rings follow Bézier frames, with root flares, irregular cross sections and separate cap normals. UVs run around and along the tube. Seam normals are averaged. Seeded repeating bark color uses sRGB and the relief map stays linear. Both maps use the standard material lighting path.

The worker attaches blades to the wood surface using four staggered shoot ranks. Placement varies along the shoot, and blades sweep outward and toward the shoot tip. A near blade is a flattened, curved 3D mesh with a raised center and tapered end. The distant mesh is a wider, folded four-triangle blade. Vertex color brightens the blade tip, and linear instance color varies among interior green, lateral growth and lighter tips. All needles share a PBR material.

Snow uses shallow, closed saddles centered on real secondary shoots and some tertiary twigs. Selection weights exposure, slope, wind direction and spatially correlated pockets. Changes in width, depth and surface profile taper the snow into the foliage, where individual needles can protrude. A seeded linear bump texture supplies fine relief. Coverage 0, 0.24 and 0.52 give None, Thin and Moderate in the showcase controls.

## Batches and LOD

Branches are assigned to four height bands and three azimuth sectors by primary shoot. Each populated region shares a matrix buffer and color buffer between its near and far meshes. The worker transfers those buffers directly. Far draws a prefix of the same pool. Interleaved ranks distribute the reduced instances across the branches. Buffer attributes stay static while orbiting.

Distance checks use the closest point of the local region box, scaled by tree height. The near-to-far threshold is 108% of the tier distance and the far-to-near threshold is 92%. Frustum tests use Three.js bounding spheres. Foliage diagnostics count visible instances from active main-camera representations before depth rejection. Renderer triangle and draw counts include ground, sky, shadow calls when the static map refreshes, and enabled HDR and Bloom passes.

The static shadow map refreshes on generation, relevant debug changes, shadow changes and context restore. It stays in GPU memory while the camera orbits. The shadow silhouette can retain the foliage LOD active when the map was built. See [M2 performance](../milestones/M2.md#rtx-4060-ti) for the regional and whole-tree measurements.
