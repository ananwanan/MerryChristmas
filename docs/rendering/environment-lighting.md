# Environment lighting

The winter environment starts as a 256×128 equirectangular map of linear half-float radiance. It combines a colder upper hemisphere, dim snow bounce and broad cool and warm lobes. The background remains a low-frequency sky and fog matching the active preset. The environment serves lighting, so the reflection lobes can represent lights outside the camera frame.

Three.js PMREM converts the panorama to its roughness-filtered cube-UV map. The renderer caches one target per visited environment and lends it to successive scenes. Winter Night, Golden Christmas and Moonlit Forest use the same map with independent direct-light and grade values. Neutral Material Review uses the bundled RoomEnvironment. The cache attempts RoomEnvironment if the winter prefilter throws on an HDR device. Direct lights remain active if environment filtering is unavailable. The renderer releases both targets on loss and re-creates the active environment when settings are reapplied.

Scene-level environment intensity adjusts reflection and irradiance. A material can also provide its own explicitly owned environment map and intensity. The lab places polished silver, brushed gold, a clear-coated red ornament, snow, bark and fir needles under the same lighting for review. All geometry and textures come from source code or Three's bundled environment.
