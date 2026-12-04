# Post-processing

RenderPipeline owns one linear RGBA16F scene color target and an attached depth texture. With HDR MSAA active, Three renders into multisampled storage and resolves color and, when required, depth. A single main geometry pass supplies color and depth to every downstream effect. A cached moon shadow can refresh independently.

| Stage | Implementation |
|---|---|
| Ambient occlusion | A reduced-resolution spiral tests a metric radius around depth-reconstructed view positions. Neighbor depths reconstruct the normal on the closest depth surface. Distance, angle and screen boundaries limit the response. The output packs visibility and view depth. |
| Bloom | A reduced-size soft-knee luminance extraction preserves HDR emitters. Two separable Gaussian draws generate a bloom texture. Strength applies in the final composite, leaving ordinary foliage and snow below the threshold. |
| Depth of field | The final shader uses signed circle of confusion and a spiral gather in HDR. Depth comparisons reject blur across sharp foreground silhouettes, and nearby defocused foreground can influence the background. Foreground and background edge handling is approximate. |
| Composition | The output shader applies depth-aware bilateral AO upsampling, concentrated in shadow and midtone ranges, and reduces the AO contribution on blurred pixels. Bloom is added after the depth gather. Grading, ACES exposure and sRGB conversion follow. |

AO is a screen-space indirect-light approximation. It cannot see occluders outside the frame or behind the resolved first surface. Bilateral upsampling reduces dark halos at discontinuities where blended MSAA color and resolved depth represent different coverage. AO Only exaggerates the packed occlusion for inspection. Scene depth and material base color, world normals, roughness and shadow influence have separate views. Switch to Beauty to restore normal composition.

Three r187's SSAOPass builds an override normal/depth buffer. GTAOPass can use a caller-provided G-buffer, and its default path also builds a normal buffer. Reconstructing normals from the view depth already required by DOF keeps the existing forward pipeline and gives a measurable contact effect with a reduced-resolution draw. Crown and ground tints provide geometric contact cues during direct rendering.

Auto focus uses CameraManager's orbit target and critically approaches the target on the current frame loop. Detail presets apply full aperture and overview presets reduce it. Manual distance ranges from 0.08 to 100 m. Aperture and maximum blur are independent, and the latter uses CSS pixel units with DPR compensation. Capture mode snaps focus to the chosen distance and performs no GPU readback for autofocus. The DOF sample count comes from the quality tier.

The HDR scene target belongs to the pipeline. Full-screen passes share one small geometry and keep only their own targets and materials. The output draws directly to the default framebuffer. Settings typically change uniforms, while size and MSAA changes recreate the relevant attachments. Direct mode releases HDR target storage and keeps the lightweight shader objects for later reuse. Disposing the engine or losing context closes the full scope. Unsupported HDR or a target failure returns to the direct Three path.

### Transparent effects in M4–M6

Render transparent particles within the same HDR scene color target with depth test active. Particles that leave depth writes off obey opaque scene occlusion and contribute to luminance bloom. The current DOF will classify their color by the underlying opaque depth. Per-particle lens blur, soft intersections or emissive particles behind transparent ornament surfaces need explicit depth handling or a compositing stage keyed to the particle depth. Avoid a main-scene second geometry submission to produce emissive masks. Use the existing FrameLoop time and keep the tree's crown, attachment and regeneration interfaces as the particle emitter inputs.
