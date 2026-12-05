import {
  BackSide, BufferGeometry, Color, Float32BufferAttribute, Mesh, Points, SphereGeometry, Vector3, type PerspectiveCamera,
} from 'three';
import type { MaterialLibrary } from '../../renderer/materials/MaterialLibrary';
import { lightingPresets, type LightingPreset } from '../../renderer/lighting/LightingPreset';
import type { ResourceManager } from '../../resources/ResourceManager';
import { SeededRandom } from '../tree/SeededRandom';
import type { EnvironmentConfig } from './EnvironmentConfig';

export function winterMoonDirection(style: LightingPreset) {
  return new Vector3(style === 'Moonlit Forest' ? -0.46 : 0.025, 0.253, -0.97).normalize();
}

const noise = /* glsl */ `
  float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float noise2(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
      mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
  }
`;

const fragment = /* glsl */ `
  varying vec3 skyRay;
  uniform vec3 horizon;
  uniform vec3 zenith;
  uniform vec3 moonDirection;
  uniform float moonOn;
  uniform float phase;
  uniform float aurora;
  uniform int auroraLayers;
  uniform float clouds;
  uniform float time;
  uniform float flow;
  uniform float salt;
  ${noise}
  vec3 curtain(vec3 d, float layer) {
    float az = atan(d.x, -d.z);
    float t = time * flow * 0.044;
    float track = az * 4.2 + layer * 1.61;
    float warp = noise2(vec2(track * 0.67 - t * 0.42, salt + layer));
    float edge = 0.303 + 0.059 * sin(track * 1.29 + warp * 1.43 + t * 0.31)
      + 0.038 * sin(track * 2.58 + 1.38 - t * 0.36) + layer * 0.057;
    float co = (d.y - edge) / (0.16 + 0.025 * sin(track * 1.7));
    float veil = smoothstep(-0.075, 0.08, co) * exp(-max(0.0, co) * 2.7);
    float strand = noise2(vec2(az * 113.0 + 1.9 * warp + d.y * 3.6 - t * 3.0, salt + layer + t * 0.24));
    float fine = noise2(vec2(az * 233.0 + d.y * 8.0 + warp * 5.0 + layer * 7.0, 2.4 + t * 0.36));
    float ends = exp(-pow(abs(az - 0.25 - layer * 0.19) * 1.55, 4.0));
    float drapery = (0.23 + 0.77 * pow(strand, 1.58)) * (0.63 + fine * 0.37);
    vec3 emerald = vec3(0.013, 0.32, 0.184);
    vec3 violet = vec3(0.148, 0.063, 0.243);
    return mix(emerald, violet, smoothstep(0.03, 0.62, co)) * veil * drapery * ends;
  }
  void main() {
    vec3 d = normalize(skyRay);
    vec3 color = mix(horizon, zenith, smoothstep(-0.075, 0.57, d.y));
    float separation = max(0.0, 1.0 - dot(d, moonDirection));
    color += moonOn * vec3(0.16, 0.29, 0.48) * (0.20 * exp(-separation * 128.0) + 0.09 * exp(-separation * 17.0));
    if (moonOn > 0.0 && separation < 0.00038) {
      vec3 right = normalize(cross(vec3(0, 1, 0), moonDirection));
      vec3 up = cross(moonDirection, right);
      vec2 uv = vec2(dot(d, right), dot(d, up)) / 0.022;
      float r2 = dot(uv, uv);
      float fill = 1.0 - smoothstep(0.93, 1.07, r2);
      float sphere = sqrt(max(0.0, 1.0 - r2));
      float terminator = dot(vec3(uv, sphere), vec3(sin(phase * 3.141593), 0.0, -cos(phase * 3.141593)));
      float maria = noise2(uv * 5.8 + vec2(3.3, -5.6)) * 0.51 + noise2(uv * 16.0) * 0.18;
      float crater = noise2(uv * 41.0) * 0.065;
      vec3 face = vec3(0.78, 0.91, 1.13) * ((0.96 - maria - crater) * smoothstep(-0.11, 0.14, terminator) + 0.07);
      color = mix(color, face * 1.78, fill);
    }
    if (aurora > 0.0 && d.y > 0.18 && d.y < 0.79 && d.z < -0.23) {
      vec3 volume = curtain(d, 0.0);
      if (auroraLayers > 1) volume += 0.48 * curtain(d, 1.0);
      if (auroraLayers > 2) volume += 0.27 * curtain(d, 2.0);
      color += volume * aurora;
    }
    if (clouds > 0.0 && d.y > -0.026 && d.y < 0.49) {
      vec2 p = d.xz / (0.43 + d.y) * 5.9 + vec2(time * 0.009, -time * 0.005);
      float fbm = noise2(p) * 0.57 + noise2(p * 2.21 + 19.1) * 0.28 + 0.15 * noise2(p * 4.5);
      float bank = smoothstep(0.58 - clouds * 0.29, 0.89 - clouds * 0.13, fbm)
        * smoothstep(-0.025, 0.10, d.y) * (1.0 - smoothstep(0.095, 0.48, d.y));
      color = mix(color, mix(zenith, horizon, 0.74) * vec3(0.91, 1.04, 1.15), bank * clouds * 0.9);
    }
    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class WinterSky {
  readonly dome;
  readonly stars;
  private readonly uniforms = {
    horizon: { value: new Color() }, zenith: { value: new Color() }, moonDirection: { value: new Vector3() },
    moonOn: { value: 1 }, phase: { value: 0.88 }, aurora: { value: 0 }, auroraLayers: { value: 0 },
    clouds: { value: 0 }, time: { value: 0 }, flow: { value: 1 }, salt: { value: 0 },
  };

  constructor(owner: ResourceManager, library: MaterialLibrary, seed: number, starCount: number) {
    const random = new SeededRandom(seed).fork(713);
    this.uniforms.salt.value = random.range(0, 95);
    const geometry = owner.own(new SphereGeometry(214, 36, 22));
    this.dome = new Mesh(geometry, library.shader({
      side: BackSide, depthWrite: false, uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        varying vec3 skyRay;
        void main() {
          skyRay = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: fragment,
    }));
    this.dome.name = 'Winter atmosphere and aurora';
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -100;

    const points = owner.own(new BufferGeometry());
    const position = new Float32Array(starCount * 3), style = new Float32Array(starCount * 3);
    const direction = new Vector3();
    for (let i = 0; i < starCount; i++) {
      const y = random.range(0.045, 0.998), az = random.range(0, Math.PI * 2), r = Math.sqrt(1 - y * y);
      direction.set(Math.cos(az) * r, y, Math.sin(az) * r).multiplyScalar(212).toArray(position, i * 3);
      style.set([random.float(), random.float(), random.float()], i * 3);
    }
    points.setAttribute('position', new Float32BufferAttribute(position, 3));
    points.setAttribute('style', new Float32BufferAttribute(style, 3));
    this.stars = new Points(points, library.shader({
      transparent: true, depthWrite: false, uniforms: { time: this.uniforms.time, moonDirection: this.uniforms.moonDirection, moonOn: this.uniforms.moonOn },
      vertexShader: /* glsl */ `
        attribute vec3 style;
        uniform float time;
        uniform float moonOn;
        uniform vec3 moonDirection;
        varying vec2 glow;
        void main() {
          vec3 d = normalize(position);
          float flare = pow(style.x, 8.0);
          float moonFade = 1.0 - moonOn * smoothstep(0.981, 0.9993, dot(d, moonDirection));
          glow = vec2((0.31 + flare * 0.59) * smoothstep(0.038, 0.32, d.y)
            * (0.94 + 0.058 * sin(time * (0.65 + style.y) + style.z * 37.3)) * moonFade, style.z);
          gl_PointSize = 1.45 + 2.25 * flare;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 glow;
        void main() {
          vec2 p = 2.0 * gl_PointCoord - 1.0;
          float d = dot(p, p);
          float alpha = exp(-d * 2.9) * (1.0 - smoothstep(0.36, 1.0, d));
          gl_FragColor = vec4(mix(vec3(0.67, 0.82, 1.0), vec3(1.0, 0.86, 0.64), glow.y * 0.67), alpha * glow.x);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    }));
    this.stars.name = 'Seeded celestial stars';
    this.stars.frustumCulled = false;
    this.stars.renderOrder = -100;
  }

  configure(config: EnvironmentConfig, style: LightingPreset, layers: number) {
    const preset = lightingPresets[style];
    const uniforms = this.uniforms;
    uniforms.horizon.value.set(preset.sky).multiplyScalar(0.80);
    uniforms.zenith.value.set(preset.zenith).multiplyScalar(0.65);
    uniforms.moonDirection.value.copy(winterMoonDirection(style));
    uniforms.moonOn.value = Number(config.moonEnabled);
    uniforms.phase.value = config.moonPhase;
    this.aurora = layers && config.auroraEnabled ? config.auroraIntensity : 0;
    uniforms.aurora.value = this.aurora;
    uniforms.auroraLayers.value = Math.min(layers, config.auroraQuality + 1);
    uniforms.flow.value = config.auroraSpeed;
    uniforms.clouds.value = config.cloudCoverage;
    this.stars.visible = config.starsEnabled;
  }

  private aurora = 0;

  update(camera: PerspectiveCamera, elapsed: number, aurora = 1) {
    this.dome.position.copy(camera.position);
    this.stars.position.copy(camera.position);
    this.uniforms.time.value = elapsed;
    this.uniforms.aurora.value = this.aurora * aurora;
  }
}
