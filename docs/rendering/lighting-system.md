# Winter lighting

The shared Lighting rig owns named moon, key, rim, hemisphere fill and one demonstration practical. The default scene uses a warm, broad front key to illuminate fir detail, a cold back moon with PCF shadows, and a restrained cool rim linked to foliage transmission. Hemisphere ground color provides the bounce approximation. A weak local warm pool adds variation without making leaves or snow emissive.

| Preset | Use |
|---|---|
| Winter Night | Default cool ambient light, warm key and rim separation |
| Golden Christmas | Warm key and transmitted rim, stronger amber practical and softer moon |
| Moonlit Forest | Cool, more directional moon with a reduced practical |
| Neutral Material Review | Balanced diffuse color and RoomEnvironment reflections |

The light rig derives its moon orthographic bounds, depth range and normal bias from scene bounds in meters. PCF uses the preset shadow size and a small light-relative sampling radius. The cached shadow is refreshed on geometry installation, shadow-relevant debug visibility changes, foliage LOD transitions, moon preset changes, shadow enable, shadow-size changes and context recovery. Modest camera movements inside an LOD band keep the cached map. The animated lab marks the shadow dirty only when its light-casting star pose changes. Ground tint and screen-space AO supply small-scale contact, so the pipeline needs one shadow-casting directional light.

`Lighting.addPractical` mounts a named unshadowed point light with a color, world position, intensity and range. Future windows, hero ornaments and the tree topper can use a small number of these lights. Large groups of bulbs should use emissive instancing and HDR bloom. The nearest relevant practicals can be driven from attachment queries in a later milestone.

See [winter environment reflections](environment-lighting.md) and the [lighting evidence](../milestones/M3.md).
