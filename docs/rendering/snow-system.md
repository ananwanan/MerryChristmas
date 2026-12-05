# Layered world-space snowfall

The tree stage uses three seeded emitter volumes. Positions are in world meters and remain fixed relative to the tree during orbit and zoom. Camera distance changes each flake's visibility envelope and perspective projection.

| Layer | Role | Approximate camera distance |
|---|---|---:|
| Far | Small, slow grains with low contrast and exponential winter fog | 9–48 m |
| Mid | Main snowfall with occasional six-armed crystal profiles | 1.7–23 m |
| Near | Fewer larger soft flakes with stronger parallax | 0.24–4.25 m |

Fall time derives from volume height and seeded terminal speed, with a mild acceleration term. Offsets and lifetimes vary per flake. Slow spinning and smooth, seed-offset drift are evaluated in the vertex shader. The wind adds steady movement and integrated sinusoidal gusts whose phases vary with the emitter origin. High and Ultra add a crosswind harmonic. The controls support Calm (0), Breeze (0.55) and Flurry (1.55), and additional values up to 2.

Horizontal wrap fades near volume edges. Each flake fades near the ceiling and before it meets the ground. These two envelopes conceal life and spatial wraps without CPU respawning. Mid crystals vary by tier. Near flakes are softened using their radial profile and the same capped lens parameters as the other particles. The scene's exponential fog attenuates all layers, most strongly at far distances.

Snow uses straight alpha and the same opaque depth test as the ribbon. Far, mid and near groups render in that order. Individual instances use fixed order inside each batch, so rare interpenetrating flakes can blend in either order. The low opacity and modest overlap keep this subtle. Terrain accumulation is outside M4.

In M5 the same three draws cover the explorable world. Each layer wraps a repeating world-space cell around the camera and fades before crossing the layer boundary. Its world coordinate and drift come from the same seed and time after a seek. A terrain height texture and an oriented cabin roof envelope fade the flakes above opaque surfaces. The depth buffer handles occlusion at the roofline and the actual rendered silhouette. Tree Only retains the original bounded emitters.

See [near](../screenshots/m4-snow-near.png), [mid](../screenshots/m4-snow-mid.png) and [far](../screenshots/m4-snow-far.png) layer captures. Each capture isolates its named layer at the same overview pose.
