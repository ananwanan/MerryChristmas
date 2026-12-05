# Crown-adaptive magic ribbon

The default path climbs 4.65 turns from 14.5% to roughly 98% of the tree height. It queries `TreeModel.crownSurface(height, azimuth)` in local meters, so it follows the curving trunk and each azimuth's true radius. A triangular radial filter spans 25 samples to bridge isolated gaps. Seeded angular and radial variations, a widening offset toward the base and a short blend toward the tip keep the silhouette natural. The path is open and its opacity fades at both ends. Approximately equal arc-length samples give the moving heads smooth speed through wide and narrow turns.

The ribbon is built from small flecks with varied cross-section offsets, warm-white and honey colors and a traveling density envelope. Six independent head phases and rates have short trains of velocity-aligned samples. Opacity diminishes along each train and each billboard feathers toward its trailing edge. SparkleSystem uses the same path texture and a separate seed stream. It moves some short-lived motes away from the ribbon, moves some just inside the branches and reserves others for the summit. Individual phases mix slow rising, gust response, gradual life fades and brief star shapes.

Both systems use additive blending with ordinary opaque depth test. Radiance stays warm through the existing ACES output transform. Thin branches interrupt the ribbon, leaving intermittent gaps seen most clearly from behind. The front and rear paths remain legible with bloom off. Nearby billboards retain soft edges and screen-size limits in macro views.

See [particle architecture](../architecture/particle-system.md), [three-quarter view](../screenshots/m4-tree-three-quarter.png), [ribbon detail](../screenshots/m4-ribbon-detail.png) and [summit sparkles](../screenshots/m4-sparkles.png).
