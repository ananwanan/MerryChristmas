import { ShaderMaterial, Vector2, type Texture, type WebGLRenderer } from 'three';
import type { Settings } from '../../settings/SettingsManager';
import { colorTarget, screenVertex, uniforms, type FullScreenPass } from './FullScreenPass';

export class BloomPass {
  private readonly first = colorTarget('Bloom bright/vertical');
  private readonly second = colorTarget('Bloom horizontal');
  private readonly values = uniforms({
    inputColor: null as Texture | null, direction: new Vector2(),
    sourcePixel: new Vector2(), threshold: 1.65, extract: true,
  });
  private readonly material = new ShaderMaterial({
    name: 'Soft-knee bloom', uniforms: this.values, vertexShader: screenVertex,
    depthTest: false, depthWrite: false, toneMapped: false,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform sampler2D inputColor;
      uniform vec2 direction;
      uniform vec2 sourcePixel;
      uniform float threshold;
      uniform bool extract;
      vec3 highlight(vec2 uv) {
        vec3 color = texture2D(inputColor, uv).rgb;
        float lum = dot(color, vec3(0.2126, 0.7152, 0.0722));
        float knee = max(0.02, threshold * 0.20);
        float soft = clamp(lum - threshold + knee, 0.0, 2.0 * knee);
        float gain = max(lum - threshold, soft * soft / (4.0 * knee));
        return color * max(0.0, gain) / max(lum, 0.001);
      }
      void main() {
        vec3 color;
        if (extract) {
          color = 0.25 * (highlight(vUv + sourcePixel) + highlight(vUv - sourcePixel)
            + highlight(vUv + sourcePixel * vec2(-1.0,1.0)) + highlight(vUv + sourcePixel * vec2(1.0,-1.0)));
        } else {
          color = texture2D(inputColor, vUv).rgb * 0.227027;
          color += (texture2D(inputColor,vUv + direction * 1.384615).rgb
            + texture2D(inputColor,vUv - direction * 1.384615).rgb) * 0.316216;
          color += (texture2D(inputColor,vUv + direction * 3.230769).rgb
            + texture2D(inputColor,vUv - direction * 3.230769).rgb) * 0.070270;
        }
        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });

  get texture() { return this.first.texture; }

  resize(width: number, height: number, scale: number) {
    const w = Math.max(1, Math.round(width * scale * 0.5)), h = Math.max(1, Math.round(height * scale * 0.5));
    this.first.setSize(w, h);
    this.second.setSize(w, h);
    this.values.sourcePixel.value.set(0.65 / width, 0.65 / height);
  }

  render(renderer: WebGLRenderer, screen: FullScreenPass, input: Texture, settings: Readonly<Settings>) {
    const { inputColor, direction, threshold, extract } = this.values;
    inputColor.value = input;
    extract.value = true;
    threshold.value = settings.threshold;
    screen.render(renderer, this.material, this.first);
    extract.value = false;
    const reach = 0.75 + settings.radius * 3.4;
    inputColor.value = this.first.texture;
    direction.value.set(reach / this.first.width, 0);
    screen.render(renderer, this.material, this.second);
    inputColor.value = this.second.texture;
    direction.value.set(0, reach / this.second.height);
    screen.render(renderer, this.material, this.first);
  }

  releaseTargets() { this.second.dispose(); this.first.dispose(); }
  dispose() { this.releaseTargets(); this.material.dispose(); }
}
