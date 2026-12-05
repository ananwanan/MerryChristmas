# Rendering engine

`main.ts` loads `app/Application.ts`. Application manages mounting, settings, render status, page listeners, diagnostics and scene registration. Engine owns SceneManager, Renderer, RenderPipeline, CameraManager, RenderStatistics and FrameLoop. Scene modules own their lighting and content. `ChristmasTreeScene` is the normal entry. `ChristmasLab` retains the M0 star and the M1 regression entry.

| Directory under `src/` | Responsibility |
|---|---|
| `app/` | Mount, page lifecycle, retry, and application settings integration |
| `core/` | Engine, frame scheduling, simulation time |
| `camera/` | Perspective camera, OrbitControls, pose serialization, resizing and reset |
| `renderer/` | WebGL 2 capabilities, scene color and depth, pipeline and statistics |
| `renderer/postprocessing/` | Depth-based AO and focus, bloom and final HDR composition |
| `renderer/lighting/`, `renderer/materials/` | Light rig, environment filtering, and material factories |
| `resources/` | Shared resource ownership and texture loading |
| `scene/`, `scene/validation/`, `scene/tree/`, `scene/environment/` | Scene lifecycle, Christmas Rendering Lab and the fir showcase |
| `settings/`, `ui/` | Versioned settings, presets and diagnostics |

## Frame and camera

One requestAnimationFrame chain drives camera update, scene update, and rendering. The fir renders continuously while a visible particle batch animates. A static fir renders on camera, viewport, setting and geometry changes. The resumed capture entry can continuously sample a static scene. Pause reasons compose across visibility, bfcache, context loss, and manual or capture control. The first frame after start or resume advances the simulation by zero seconds. The clock clamps subsequent wall intervals to 100 ms before time scaling, which bounds movement after a stall. An explicit step advances a stopped or paused simulation by 1/60 second at the default time scale. Fixed capture seeks the same clock before drawing. Reduced-motion preference freezes scene animation while leaving camera interaction responsive.

The active scene supplies camera presets, projection limits and optional bounds. OrbitControls supports drag, wheel, touch and damping, with bounded distance and tilt. A resize scales the camera offset around the current target using the preset's aspect-aware fit. The overview fits the projected bounds and its detail cameras follow generated branches and snow. The serialized pose contains position, target and quaternion. Orbit restoration derives orientation from position and target against the fixed world up vector. Lens autofocus uses the orbit target and runs on the same loop. Static drawing can continue briefly while focus settles, then returns to on-demand rendering.

## Scene integration

Register a factory with SceneManager using its scene ID. The manager constructs and configures a candidate before publishing it, and releases it on synchronous initialization failure. A scene may report readiness asynchronously and notify Engine when its content is available. The tree builds its geometry on a worker while Engine continues to manage the single frame loop. A failed regeneration keeps the previous tree. Scene update receives the shared clock and active camera, restore rebuilds GPU-only products, and dispose releases the scene's ownership scope.

The normal URL opens the winter environment. Use `?scene=tree` for Tree Only and `?scene=lab` for the lab. The corresponding capture entry points are `?capture&scene=winter`, `?capture&scene=tree` and `?capture`.

## Context and statistics

Three.js registers its context-restoration listener before Engine. The loss event pauses rendering, removes stale WebGL registrations and releases GPU-only products. Restoration refreshes capability probes, reinitializes timer queries, reconfigures the HDR targets, regenerates the active PMREM on demand and resumes once all pause reasons clear. CPU geometry and texture sources remain available for upload. Explicit retry replaces the canvas and mounts a fresh renderer using the saved settings.

RenderStatistics disables Three's automatic per-render reset and resets once per Engine draw. Calls and primitive counts include the shadow and post-processing passes reported by renderer.info. Memory counters describe Three's registered resources. They have no byte or VRAM interpretation. FPS and P95 in the panel use up to 120 engine draw intervals. CPU time measures app-side update and rendering submission. A single WebGL timer query can be pending, and the latest available elapsed result is invalidated on GPU disjoint or context loss. Unsupported or pending GPU time reads N/A. The panel refreshes at most every 400 ms during steady rendering.

See [post-processing](../rendering/post-processing.md), [color management](../rendering/color-management.md), [quality presets](../rendering/quality-presets.md), and [resource ownership](resource-lifecycle.md).
