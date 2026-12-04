# Material system

A scene owns one MaterialLibrary and all borrowed maps and materials through ResourceManager. Named standard and physical variants share an instance within that library. A name identifies a fixed configuration for the life of that library. Create a distinct name for a different configuration or update the owned material's values deliberately. Unnamed definitions create an independently configurable instance. Three shares compiled programs across compatible materials. Shader extensions add a stable versioned program key, and shared debug or lighting uniforms update without recompiling for value changes.

The factory validates finite scalar domains and texture roles. Standard supports color, normal and bump maps, roughness, metalness, AO, emission and environment intensity. Physical adds clearcoat and transmission for future ornaments and glass. The lab's red ornament uses clearcoat while the high-gloss silver and brushed gold use standard PBR with different roughness. Actual transmission may require Three's separate transmissive scene path, so most branch and ornament surfaces can use the simpler material.

| Material | Inputs | Surface response |
|---|---|---|
| Fir bark | 256² sRGB albedo and RGBA data maps | Warped vertical plates, narrow fissures, shorter cross grain and local moisture. Packed red relief drives bump and green drives roughness. |
| Fir foliage | Linear vertex and instance colors | Region- and age-dependent color, double-sided normals, filtered wax sheen and thin-leaf lighting. |
| Branch snow | 128² packed data, vertex tint, tapered branch mesh | Red relief, green roughness and blue reflectance variation describe powder and microcrystals with derivative-based normals. |
| Ground snow | Same packed snow texture, world-scaled planar UV and contact tint | Rough blue snow, shallow relief and small direct diffuse backscatter response. |

Bark and snow tiles use seeded periodic value noise, mipmaps and up to 4× anisotropic filtering within device limits. Mip filtering damps subpixel bump and roughness variation. Procedural bytes remain available for context restoration. Wood UVs wrap around cross sections and run along the branch tangent at separate trunk and twig scales. Snow integrates color and shape at the edge by tapering the saddle into needles and darkening the underside and thin ends. A few front-facing clumps remain recognizable in the tight snow view.

See [foliage material and LOD](foliage-material.md) and [material review](../screenshots/m3-material-review.png).
