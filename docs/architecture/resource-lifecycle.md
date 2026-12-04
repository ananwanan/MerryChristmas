# Resource lifecycle

A ResourceManager owns disposables by object identity and releases them in reverse registration order. Registering the same resource twice within an owner still releases it once. Every cleanup runs even if a prior cleanup throws. Owners close idempotently. Use one owner per resource and hand out borrowed references to meshes or materials that share it.

| Owner | Examples |
|---|---|
| Application | Page and UI listeners, active Engine |
| Engine | Frame loop, resize observer, context listeners, controls, WebGL renderer, scene and pipeline managers, timer queries |
| Scene module | Object tree, material library, geometry, textures, lights, directional shadow map and filtered environment |
| RenderPipeline | Composer with its pair of targets, render pass, Bloom pass and its mip targets, and output pass |
| Temporary environment build | RoomEnvironment source meshes and PMREMGenerator scratch resources |

SceneManager releases a failed candidate and retains its existing scene. The lab's objects borrow shared sphere geometry and materials until its entire ownership scope is disposed. Geometry and materials are explicit registrations. Three's material disposal does not recursively dispose borrowed textures. Render-target owners also own their attached textures, including the scene environment. Rebuilds dispose old targets before holding new GPU products. The renderer's per-context caches are released with the renderer.

The lab uploads a seeded CanvasTexture as its snow color map. ResourceManager also accepts local texture URLs through TextureLoader. An unfinished browser image request can complete after the owner closes. The resulting texture is disposed on arrival and the awaiting caller receives AbortError. A later glTF or HDRI loader should use the same closed-owner check and register its owned graph and GPU products before publishing them. Caller-owned or shared-cache assets need a lifetime that covers every borrowing scene.

Development reload, non-persisted pagehide and explicit remount all dispose the previous Application and Engine. A persisted pagehide keeps the owners live and pauses the frame loop. A context loss leaves CPU scene sources intact and recreates GPU-only results after restoration.
