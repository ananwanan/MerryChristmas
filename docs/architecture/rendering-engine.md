# Rendering engine

`main.ts` loads `app/Application.ts`. Application manages mounting, settings, the render status, page lifecycle listeners, and the diagnostics panel. Engine owns the current SceneManager, Renderer, RenderPipeline, CameraManager, RenderStatistics, and FrameLoop. Scene modules own their content. The validation scene lives in `scene/validation/ChristmasLab.ts` and reuses the M0 star geometry.

| Directory under `src/` | Responsibility |
|---|---|
| `app/` | Mount, page lifecycle, retry, and application settings integration |
| `core/` | Engine, frame scheduling, simulation time |
| `camera/` | Perspective camera, OrbitControls, pose serialization, resizing and reset |
| `renderer/` | WebGL 2 capabilities, render targets, composer, statistics |
| `renderer/lighting/`, `renderer/materials/` | Light rig, environment filtering, and material factories |
| `resources/` | Shared resource ownership and texture loading |
| `scene/`, `scene/validation/` | Scene modules and Christmas Rendering Lab |
| `settings/`, `ui/` | Versioned settings, presets and diagnostics |

## Frame and camera

One requestAnimationFrame chain drives camera update, scene update, and rendering. Pause reasons compose across visibility, bfcache, context loss, and manual or capture control. The first frame after start or resume advances the simulation by zero seconds. The clock clamps subsequent wall intervals to 100 ms before time scaling, which bounds movement after a stall. An explicit step advances a stopped or paused simulation by 1/60 second. Reduced-motion preference freezes scene animation while leaving camera interaction responsive.

The perspective camera targets the display platform. OrbitControls supports drag, wheel, touch and damping, with bounded distance and tilt. A resize changes the perspective ratio and scales the camera offset around the current target to preserve the user's orbit and relative framing. The serialized pose contains position, target and quaternion. Orbit restoration derives orientation from position and target against the fixed world up vector. Camera roll and authored cinematic paths belong to the later camera milestone.

## Scene integration

Register a SceneModule with SceneManager. Its initialize method builds the scene and its owned resources. Its update receives the shared simulation delta and elapsed time. Its restore method rebuilds GPU-only products, and dispose releases its ownership scope. A scene can group future tree, winter environment, snow, ribbon, gifts, cottage and character modules by ownership or transform and call their updates from its own update. SceneManager switches only after successful initialization.

## Context and statistics

Three.js registers its context-restoration listener before Engine. The loss event cancels the render loop and shows a status message. Restoration refreshes capability probes, reinitializes timer queries, discards old composer buffers, regenerates PMREM, reapplies current settings and resumes once all pause reasons clear. Original geometry and texture sources remain available for Three.js re-upload. Explicit retry replaces the canvas and mounts a fresh renderer using the saved settings.

RenderStatistics disables Three's automatic per-render reset and resets once per Engine draw. Calls and primitive counts include the shadow and post-processing passes reported by renderer.info. Memory counters describe Three's registered resources. They have no byte or VRAM interpretation. FPS and P95 in the panel use up to 120 engine draw intervals. CPU time measures app-side update and rendering submission. A single WebGL timer query can be pending, and the latest available elapsed result is invalidated on GPU disjoint or context loss. Unsupported or pending GPU time reads N/A. The panel refreshes at most every 400 ms during steady rendering.

See [color management](../rendering/color-management.md), [quality presets](../rendering/quality-presets.md), and [resource ownership](resource-lifecycle.md).
