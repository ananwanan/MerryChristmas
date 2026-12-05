# Environment lighting

The winter environment starts as a 256×128 equirectangular map of linear half-float radiance. It combines a colder upper hemisphere, dim snow bounce and broad cool and warm lobes. The background remains a low-frequency sky and fog matching the active preset. The environment serves lighting, so the reflection lobes can represent lights outside the camera frame.

Three.js PMREM converts the panorama to its roughness-filtered cube-UV map. The renderer caches one target per visited environment and lends it to successive scenes. Winter Night, Golden Christmas and Moonlit Forest use the same map with independent direct-light and grade values. Neutral Material Review uses the bundled RoomEnvironment. The cache attempts RoomEnvironment if the winter prefilter throws on an HDR device. Direct lights remain active if environment filtering is unavailable. The renderer releases both targets on loss and re-creates the active environment when settings are reapplied.

Scene-level environment intensity adjusts reflection and irradiance. A material can also provide its own explicitly owned environment map and intensity. The lab places polished silver, brushed gold, a clear-coated red ornament, snow, bark and fir needles under the same lighting for review. All geometry and textures come from source code or Three's bundled environment.

## M5 clearing and cottage

The winter profile uses the same direction for the visible lunar disc and the directional light. Its soft broad IBL shares the existing winter PMREM. The sky palette drives the `FogExp2` color so distant PBR objects, stars, smoke and snow retain related cool tones.

The tree key and bounce stage the clearing. The windows add one warm practical and two lamps add local spill along the trail. Eave bulbs and lantern glass share emissive materials. Moon shadows stay fitted to the main tree, and the window and lantern practicals use local attenuation without shadow maps. Forest and cabin grounding uses baked-in vertex contact terms, terrain shaping and screen-space AO when enabled. The animated sky, wind and smoke leave the shadow cache clean. The existing tree LOD changes can invalidate it.
