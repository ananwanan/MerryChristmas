# Resource lifecycle

A ResourceManager owns disposables by object identity and releases them in reverse registration order. Registering the same resource twice within an owner still releases it once. Every cleanup runs even if a prior cleanup throws. Owners close idempotently. Use one owner per resource and hand out borrowed references to meshes or materials that share it.

| Owner | Examples |
|---|---|
| Application | Page and UI listeners, active Engine |
| Engine | Frame loop, resize observer, context listeners, controls, WebGL renderer, scene and pipeline managers, timer queries |
| Scene module | Object tree, material library, geometry, textures, lights, directional shadow map and tree worker |
| Tree generation | Wood and snow geometries, near and far blade geometry, region instance attributes and an optional debug overlay |
| RenderPipeline | One HDR scene target with attached depth, one reduced AO target, two reduced bloom targets, shared full-screen geometry and three shader materials |
| Renderer EnvironmentLighting | PMREM targets for winter and studio environments, borrowed by scene lighting rigs |
| Temporary environment build | Linear half-float sky or RoomEnvironment source and PMREMGenerator scratch resources |

SceneManager releases a failed candidate and retains its existing scene. The lab's objects borrow shared sphere geometry and materials until its entire ownership scope is disposed. Geometry and materials are explicit registrations. Three's material disposal does not recursively dispose borrowed textures. Render-target owners also own their attached textures, including the scene environment. Rebuilds dispose old targets before holding new GPU products. The renderer's per-context caches are released with the renderer.

Scene libraries cache their seeded textures and named material variants. The tree's generated content and the lab's material specimens borrow those resources. ResourceManager also accepts local texture URLs through TextureLoader. An unfinished browser image request can complete after the owner closes. The resulting texture is disposed on arrival and the awaiting caller receives AbortError. A later glTF or HDRI loader should use the same closed-owner check and register its owned graph and GPU products before publishing them. Caller-owned or shared-cache assets need a lifetime that covers every borrowing scene.

Scene replacement passes the current scene and camera directly into the pipeline each frame. The pipeline keeps its targets and shaders across replacements and ordinary settings changes. Changing HDR samples invalidates only scene storage. Backing resolution changes resize affected targets in physical pixels. Recreating or resizing the scene target also recreates its attached depth storage under Three's render-target ownership. Framebuffer validation runs on its next use. Direct mode releases HDR storage and preserves the pass shaders. Each context recovery invalidates the shadow and environment caches before the next draw.

Development reload, non-persisted pagehide and explicit remount all dispose the previous Application and Engine. A persisted pagehide keeps the owners live and pauses the frame loop. A context loss leaves CPU scene sources intact and recreates GPU-only results after restoration.

A tree scene owns one worker and up to one pending replacement request in addition to the build in progress. Rapid settings changes replace the pending request. Superseded results are discarded and the current model stays visible until the latest result is ready. Disposal terminates the worker and cancels unresolved requests. Generated arrays transfer into geometry attributes and become the CPU source for WebGL context restoration. The scene owns the shared bark, needle and snow materials and textures. Each generation owns its meshes and geometry, and both foliage representations borrow the same instance attributes until disposal. Debug overlays have a separate owner and can be replaced independently.
