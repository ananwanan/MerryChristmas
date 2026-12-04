import { ShaderMaterial, Vector2, Vector3, type Texture, type WebGLRenderer } from 'three';
import type { Settings } from '../../settings/SettingsManager';
import { lightingPresets } from '../lighting/LightingPreset';
import { depthOfField } from './DepthOfField';
import { depthFunctions, screenVertex, uniforms, type FullScreenPass } from './FullScreenPass';

const outputViews = { beauty: 0, depth: 1, ao: 2, 'base-color': 3, 'world-normal': 3, roughness: 3, shadow: 3 };

export class ColorOutputPass {
  private readonly values = uniforms({
    sceneColor: null as Texture | null, sceneDepth: null as Texture | null,
    occlusionTexture: null as Texture | null, bloomTexture: null as Texture | null,
    clipPlanes: new Vector2(), aoSize: new Vector2(), maximumBlurUv: new Vector2(),
    aoStrength: 0, bloomStrength: 0, dofTaps: 0, focusDistance: 1, aperture: 0,
    aoAvailable: false,
    viewMode: 0, gradeEnabled: true, whiteBalance: new Vector3(),
    contrast: 1, saturation: 1, cool: 0, warm: 0,
  });
  private readonly material = new ShaderMaterial({
    name: 'HDR composition and cinema output', uniforms: this.values, vertexShader: screenVertex,
    depthTest: false, depthWrite: false,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform sampler2D sceneColor;
      uniform sampler2D occlusionTexture;
      uniform sampler2D bloomTexture;
      uniform vec2 aoSize;
      uniform float aoStrength;
      uniform bool aoAvailable;
      uniform float bloomStrength;
      uniform int viewMode;
      uniform bool gradeEnabled;
      uniform vec3 whiteBalance;
      uniform float contrast;
      uniform float saturation;
      uniform float cool;
      uniform float warm;
      const vec3 lumaWeights = vec3(0.2126, 0.7152, 0.0722);
      ${depthFunctions}
      ${depthOfField}
      float visibility(vec2 uv, float depth) {
        vec2 p = uv * aoSize - 0.5;
        vec2 fraction = fract(p);
        vec2 first = (floor(p) + 0.5) / aoSize;
        float sum = 0.0, weight = 0.0;
        for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) {
          vec2 corner = vec2(float(x), float(y));
          vec2 dim = mix(1.0 - fraction, fraction, corner);
          vec2 ao = texture2D(occlusionTexture, first + corner / aoSize).rg;
          float w = dim.x * dim.y * (1.0 - smoothstep(0.016, 0.085, abs(depth - ao.y) / max(depth, 0.15)));
          sum += ao.x * w;
          weight += w;
        }
        return mix(1.0, sum / max(weight, 0.0001), smoothstep(0.03, 0.5, weight));
      }
      vec3 grade(vec3 color) {
        color *= whiteBalance;
        float lum = dot(color, lumaWeights);
        // A mid-grey pivot plus a continuous shoulder keeps HDR highlight ratios intact.
        float graded = lum * (1.0 + (contrast - 1.0) * (lum - 0.18) / (lum + 0.16));
        color *= max(0.0, graded) / max(lum, 0.0001);
        color = mix(vec3(graded), color, saturation);
        vec3 shadowTint = vec3(-0.32, 0.02, 0.65) * cool * (1.0 - smoothstep(0.025, 0.38, lum));
        vec3 highlightTint = vec3(0.44, 0.05, -0.38) * warm * smoothstep(0.12, 1.5, lum);
        return max(vec3(0.0), color * (1.0 + shadowTint + highlightTint));
      }
      void main() {
        vec3 color = texture2D(sceneColor, vUv).rgb;
        float depth = clipPlanes.y;
        if (viewMode == 1 || viewMode == 2 || aoStrength > 0.0 || dofTaps > 0) depth = depthAt(vUv);
        if (viewMode == 1) {
          float normalized = log2(1.0 + depth) / log2(1.0 + clipPlanes.y);
          color = vec3(1.0 - normalized);
        } else if (viewMode == 2) {
          color = vec3(aoAvailable ? pow(visibility(vUv, depth), 3.0) : 1.0);
        } else if (viewMode == 0) {
          float coc = dofTaps > 0 ? cocAt(depth) : 0.0;
          if (dofTaps > 0) color = bokeh(vUv, color, depth, coc);
          if (aoStrength > 0.0) {
            float indirectWeight = 1.0 - smoothstep(0.04, 0.55, dot(color, lumaWeights));
            color *= 1.0 - (1.0 - visibility(vUv, depth)) * aoStrength
                * (0.20 + 0.80 * indirectWeight) * (1.0 - 0.82 * abs(coc));
          }
          if (bloomStrength > 0.0) color += texture2D(bloomTexture, vUv).rgb * bloomStrength;
          if (gradeEnabled) color = grade(color);
        }
        gl_FragColor = vec4(color, 1.0);
        if (viewMode == 0) {
          #include <tonemapping_fragment>
        }
        #include <colorspace_fragment>
        if (viewMode == 0) {
          float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056,0.00583715))));
          gl_FragColor.rgb += (dither - 0.5) / 255.0;
        }
      }
    `,
  });

  render(renderer: WebGLRenderer, screen: FullScreenPass) { screen.render(renderer, this.material, null); }

  configure(settings: Readonly<Settings>) {
    const { viewMode, gradeEnabled, whiteBalance, contrast, saturation, cool, warm } = this.values;
    const grade = lightingPresets[settings.lightingPreset].grade;
    viewMode.value = outputViews[settings.renderView];
    gradeEnabled.value = settings.colorGrading;
    whiteBalance.value.fromArray(grade.balance);
    contrast.value = grade.contrast;
    saturation.value = grade.saturation;
    cool.value = grade.cool;
    warm.value = grade.warm;
  }

  get inputs() { return this.values; }
  dispose() { this.material.dispose(); }
}
