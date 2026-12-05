# GPU particle system

`ChristmasTreeScene` owns one `ParticleSystem`. It installs emitters when the tree worker publishes a successful model. The tree shape key excludes quality, snow coverage, snow thickness and foliage partition, so these changes retain the CPU path, seeded attributes and texture. Superseded worker results cannot replace either the tree or its emitters. Each emitter's random stream is forked by the model seed and its kind. Changing an instance count uses a stable prefix of that stream.

| Component | Responsibility |
|---|---|
| `RibbonPath` | Shape-aware sampled path and CPU interpolation for callers |
| `ParticleEmitter` | Indexed instanced quads, immutable seeds and small shader uniforms |
| `SparkleSystem` | Crown motes, ribbon dust, summit dust, rise and sparse starbursts |
| `SnowSystem` | Three depth-tested world-space volumes, materials and fog |
| `WindField` | Shared normalized wind direction, strength and GPU displacement |
| `ParticleSystem` | Tree publication, quality, draw visibility, diagnostics and graphics ownership |

The five batches submit two triangles per instance. There is one shared 513-texel RGBA32F crown path. It uses nearest samples and GLSL interpolation, requiring vertex texture sampling and no float render target. Presets select a stride through the same texture. HDR support uses the renderer's existing capability probe. Billboard size is limited in backing-buffer pixels and independent of the WebGL point-size range.

Simulation is analytic. The engine passes elapsed seconds to the scene and can seek directly through the capture interface. The normal clock advances only while the page is visible and the engine is resumed. The paused engine can advance by one frame. Reduced motion keeps the interactive camera available and holds scene time. With every emitter disabled, zero effective density or intensity, or particle speed zero, the normal tree page returns to camera-, resize- and settings-driven drawing. The capture harness can continuously submit static frames for performance comparisons.

Each graphics generation owns its geometry, shader materials and shared uniform texture through a ResourceManager. Loss detaches and releases that private group before SceneManager's generic resource traversal. Restore recreates GPU inputs from the retained model, seed and sampled path. A debug group exists only for the path and volume overlay. Color, opacity and particle camera-depth debug use uniforms in the beauty shaders. The panel reports allocated and submitted instances, current tier, effective draw batches, time and wind. Active means at least one batch is submitted. GPU-visible counts are unavailable.

## Integration

M5 can provide world-space SnowVolume bounds and a ground floor for a larger environment. A terrain height function or height texture can replace the flat particle fade and clip input as terrain is introduced. Forest and cottage meshes participate through opaque depth. Smoke can reuse the GLSL wind displacement with a different response and lifetime. M6 can build batches around `TreeModel.topAnchor` or attachment positions. M7 can sample a few CPU points with `RibbonPath.point()`. M8 can seek, pause or advance the engine time and set wind, speed and intensity through validated settings.
