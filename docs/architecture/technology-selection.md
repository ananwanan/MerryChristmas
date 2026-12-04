# Rendering technology selection

The project starts with TypeScript, Three.js WebGL 2, Vite, npm and Playwright. A link opens directly into the experience, and the built app bundles dependencies locally. Three.js supplies PBR materials, environment maps, HDR render targets, post-processing passes, glTF animation, instancing and shader materials for procedural geometry and GPU-driven effects.

| Candidate | Lighting and effects | Production and delivery |
|---|---|---|
| Three.js WebGL 2 | PBR, IBL, HDR targets and post-processing are available. Real-time indirect light needs probes or approximations. Vertex shaders can drive snow and ribbon particles. | glTF and skeletal animation support. Direct browser distribution, a single npm lockfile and broad browser coverage. CPU submission and mobile fill rate need profiling. |
| Three.js WebGPU | Compute and modern post-processing open up more particle and lighting options. | Node materials and TSL warrant a separate prototype. A WebGL 2 backend fallback is available for that renderer. |
| Rust and wgpu | Compute and explicit resource control offer a path to a custom high-performance renderer. | The team would own more of the PBR, asset, animation, post-processing and browser integration stack. Cargo handles dependencies. Worth reconsidering if measured rendering bottlenecks justify the cost. |
| C++ and OpenGL | Mature GLSL and desktop tooling. PBR, HDR and GI require external libraries or custom code. | Native builds and separate browser porting constrain sharing. Asset and animation stacks need integration. |
| C++ and Vulkan | Direct control over GPU scheduling, memory and compute. PBR, GI and cinematic effects still require substantial renderer work. | Higher setup and maintenance costs across drivers, platforms and third-party libraries. Native distribution. |
| Unreal Engine | Strong native path for high-end GI, cinematic lighting, animation and advanced effects. | Mature asset and timeline tooling. Desktop packaging and streaming would make a public link heavier to operate. |
| Godot | Integrated PBR, particles, animation and post-processing. Lighting capabilities differ across renderer configurations. | Strong editor workflow and native exports. The web compatibility path would need a visual feature comparison before adoption. |

The initial lighting plan uses a cool environment contribution, warm practical lights, directional shadows and selective post-processing. Measurements on the full scene will guide effects and quality tiers. Windows exposes an RTX 4060 Ti device in the registry. Browser renderer identification and hardware performance are recorded separately in milestone evidence.

References: [Three.js WebGLRenderer](https://threejs.org/docs/pages/WebGLRenderer), [Three.js WebGPU renderer](https://threejs.org/manual/pages/webgpurenderer), [Playwright installation](https://playwright.dev/docs/intro).
