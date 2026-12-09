# Audio system

Engine owns one AudioEngine. It owns the Web Audio context, resource cache, mixer, voices and timeline subscription. Browser audio is unlocked by the Sound control, or by a film play gesture when sound was previously enabled. The app starts rendering independently of every audio request.

Each manifest entry specifies routing, duration, encoding, default gain, loop behavior, spatial behavior and source provenance. AudioAssets shares in-flight requests, caches decoded buffers, counts failed downloads and releases references on teardown. MP3 files are bundled with the build and served from the site's own base path. Short effects and the score preload on unlock. Explore music and winter beds decode on demand. The browser requests a 32 kHz context to reduce decoded memory and retries with its default when needed.

Music, Ambience, Spatial, Effects and UI have independent gain controls under the Master gain and a light peak compressor. Per-source gain supplies the transition and staging level. The Mix report measures the compressor output from MediaRecorder.

The single listener follows the active Three.js camera. Equal-power panners apply inverse-distance attenuation to the hearth, gifts and Coco. With positioning disabled or unavailable, the source feeds its category bus directly. Listener updates are capped at 40 Hz. Sources use a 25-unit distance budget and the engine supports at most six active panners and 20 total voices, including fades. Scene replacement releases the preceding sources and preserves the user's volume preferences.
