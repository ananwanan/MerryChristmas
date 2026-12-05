# Winter environment

The production entry opens the winter scene. It shares the procedural tree, tree worker, lighting rig and GPU particle system with Tree Only. The lab remains registered at `?scene=lab`. Tree Only is available at `?scene=tree`. The fixed-time entry uses `?capture&scene=winter` for the complete scene.

`EnvironmentConfig` bounds geometry, placement and atmosphere inputs before allocation. `EnvironmentLayout` uses independent seeded streams for the terrain, planting cells, path curvature and decoration positions. The tree keeps its own seed and worker. Quality tiers use subsets of the same planting positions and sample the same analytic height field. The layout signature describes the terrain and planting inputs and excludes render-only settings.

Coordinates are in meters. The center clears a 4.5 m fir and leaves space below the crown for gifts. The cabin front connects to the curved trail. The snowfield supplies `heightAt` and `normalAt`. The path supplies a Catmull–Rom curve and a local distance query. The layout exposes a cabin-local transform, the planted trunk positions, a gift placement circle and a character spawn point. `WinterEnvironment.pickables()` enumerates the live cottage and lantern groups and any caller-owned registrations. Registration returns a removal callback. Existing tree attachment queries give M6 the crown mounting points. The tree rig exposes `Lighting.addPractical` for localized illumination.

The camera extends the tree profile with overview, clearing, cottage, trail, forest, sky and low-angle views. The same OrbitControls handles drag, pinch and zoom. The winter profile applies an analytic ground clearance and a rotated cottage envelope. The camera can orbit through open areas with the same resize and serialized-pose support used by the M2–M4 captures.

All environment assets are generated from source. A production build needs no external model, texture, font, or HDRI downloads.
