# Color management

Working color space is Linear-sRGB. Hex colors and sRGB texture inputs are decoded into that space. The procedural snow map is tagged SRGBColorSpace. Data textures such as normals, roughness and metalness use NoColorSpace. The shared texture API takes an explicit color/data flag.

```text
Scene geometry + PBR + lights + environment
  -> linear RGBA16F scene target (EffectComposer / RenderPass)
  -> optional linear luminance threshold, blur and additive bloom
  -> OutputPass: ACES Filmic with exposure, followed by sRGB encoding
  -> canvas
```

The renderer's tone mapping and output space configure OutputPass on the HDR path. RenderPass writes scene-linear values into a regular offscreen target. Disabling Bloom retains HDR and OutputPass. Disabling post-processing, choosing Low, or failing the HDR framebuffer probe uses the direct path. Three.js applies ACES and sRGB encoding when drawing that path to the canvas.

Capability detection allocates a small RGBA16F texture and checks framebuffer completeness with a depth attachment. The probe also tests device-reported half-float multisample counts before enabling HDR MSAA. Unsupported formats select the direct path. PMREM is generated from the bundled Three.js RoomEnvironment procedural scene on capable devices. It supplies broad neutral reflections for the metallic validation ornaments, with blue rim, cool hemisphere and warm directional and point lighting. On the direct path with missing half-float support, directional, point, spotlight and hemisphere lighting still operate. All validation art and textures originate from geometry or seeded project code. The environment uses Three.js's bundled MIT-licensed addon. There is no external HDRI.
