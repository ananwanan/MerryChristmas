# Color management

The renderer works in Linear-sRGB. Three decodes color inputs such as hexadecimal colors and sRGB bark albedo. Bark and snow relief and roughness use NoColorSpace. The procedural winter panorama stores Linear-sRGB radiance in half floats. HDR ranges survive directional lighting, environment reflections, composition and bloom.

```text
PBR scene and shadows → linear RGBA16F color + resolved depth
                      ↘ reduced AO field
                      ↘ reduced HDR bloom
HDR composition → optional grading → ACES Filmic + exposure → sRGB canvas
```

Color grading runs on linear HDR color with preset white balance, a luminance pivot around 0.18, saturation, cooler shadows and warmer highlights. Exposure belongs to the final Three.js ACES transform. Encoding to display sRGB happens once, followed by a sub-code-value deterministic dither. Surface and depth visualization use display encoding with the creative transform bypassed.

Capabilities are tested with a small framebuffer and the driver-reported half-float sample counts. The full-size scene target is checked on first use and after changes to its size or sample count. Low, disabled post-processing and an unsupported or failed HDR target draw directly through Three.js with ACES and the same canvas color space. A device without working half-float rendering still gets the configured directional, hemisphere and practical lights.

See [pipeline and effect order](post-processing.md) and [environment radiance](environment-lighting.md).
