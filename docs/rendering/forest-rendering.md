# Forest rendering

Three procedural species provide different stature and branch spread. Jittered planting cells use a stateless seed fork, slope checks, a separation check and clearing, porch and trail exclusions. Forest distribution thins in the distance and includes naturally denser patches. Trees remain at identical world coordinates across tiers.

Close trees combine visible trunks, radial whorls and curved sprays with shaded evergreen undersides and windward snow. Mid canopy prototypes use fewer sections and secondary sprays. Far trees retain the trunk, an irregular silhouette and lighter snow faces. All species share a vertex-color PBR material. Rotation, size and color multipliers vary per instance.

Each bounded spatial region batches instances by species and resolves the active LOD with distance hysteresis. Region bounds are tested against the view frustum, followed by Three's instanced-mesh culling. The diagnostics show active tree counts by LOD and can draw bounds or color each tier. A fast pass through a dense grove can still expose a discrete transition. The distant forest uses the same fog equation as the scene, and two procedural ridgelines extend the silhouette behind it.
