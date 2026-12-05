# Winter sky

A camera-centered shader dome combines a linear-color height gradient, broad moon scattering, low cloud noise and aurora. The dome draws before opaque objects and leaves depth available for the environment. Stars use one camera-centered point batch, with seeded brightness and color, a subtle time phase and elevation-based fading. Camera translation leaves the celestial directions unchanged. The moon and stars fade naturally toward the low atmosphere.

The moon uses an angular disc with a spherical terminator, seeded-looking maria and a handful of procedural crater frequencies. Its direction matches the directional moon in the winter rig. Configurable phase selects the illuminated crescent or disc. Light presets adjust the sky colors and the world fog color. The direct and HDR paths use the shared tone-mapping and output-color conventions.

Clouds scroll slowly through low-amplitude directional noise. Far ridgelines blend into the neighboring sky colors and screen behind the fogged forest. Sky, snow and smoke all seek the same scene clock for fixed-time capture.
