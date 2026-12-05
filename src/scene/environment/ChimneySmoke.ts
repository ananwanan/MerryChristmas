import { Color, Float32BufferAttribute, Points, BufferGeometry, Vector2, Vector3 } from 'three';
import type { ParticleLens } from '../../particles/ParticleSystem';
import { windShader, type WindField } from '../../particles/WindField';
import type { MaterialLibrary } from '../../renderer/materials/MaterialLibrary';
import type { ResourceManager } from '../../resources/ResourceManager';
import { SeededRandom } from '../tree/SeededRandom';

export class ChimneySmoke {
  readonly points;
  private readonly uniforms = {
    origin: { value: new Vector3() }, time: { value: 0 }, bufferHeight: { value: 720 },
    windDirection: { value: new Vector2() }, windStrength: { value: 0 }, detail: { value: 2 },
    haze: { value: new Color() }, density: { value: 0 },
  };

  constructor(owner: ResourceManager, library: MaterialLibrary, origin: Vector3, seed: number, count: number) {
    this.uniforms.origin.value.copy(origin);
    const random = new SeededRandom(seed).fork(70);
    const geometry = owner.own(new BufferGeometry());
    const phases = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) phases.set([i / count, random.float(), random.float(), random.float()], i * 4);
    geometry.setAttribute('position', new Float32BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute('phase', new Float32BufferAttribute(phases, 4));
    this.points = new Points(geometry, library.shader({
      transparent: true, depthWrite: false, uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        uniform vec3 origin;
        uniform float time;
        uniform float bufferHeight;
        uniform vec3 haze;
        uniform float density;
        attribute vec4 phase;
        varying vec3 tint;
        varying vec3 puff;
        ${windShader}
        void main() {
          float age = fract(phase.x + time / 10.5);
          float seconds = age * 10.5;
          vec3 center = origin;
          center.xz += windDisplacement(origin, seconds, 0.17, 2.35);
          float angle = phase.y * 6.283 + seconds * (0.67 + phase.z * 0.46);
          vec2 spin = vec2(sin(angle), cos(angle));
          center.xz += spin * (0.053 + age * (0.39 + 0.42 * phase.w));
          center.y += 0.031 + 3.85 * age - 1.35 * age * age + 0.16 * phase.z * age;
          vec4 eye = viewMatrix * vec4(center, 1.0);
          float width = 0.27 + age * (1.16 + 0.44 * phase.z);
          gl_PointSize = clamp(width * bufferHeight * projectionMatrix[1][1] / max(0.21, -2.0 * eye.z), 1.0, 190.0);
          gl_Position = projectionMatrix * eye;
          float fog = 1.0 - exp(-pow(max(0.0, -eye.z) * density, 2.0));
          tint = mix(mix(vec3(0.51, 0.40, 0.33), vec3(0.30, 0.39, 0.52), smoothstep(0.0, 0.57, age)), haze, fog);
          puff = vec3(smoothstep(0.0, 0.09, age) * (1.0 - smoothstep(0.36, 1.0, age)) * (0.105 + phase.w * 0.082), phase.y, angle);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 puff;
        varying vec3 tint;
        void main() {
          vec2 p = gl_PointCoord * 2.0 - 1.0;
          float a = sin(puff.z), b = cos(puff.z);
          p = mat2(b, a, -a, b) * p;
          float swirl = sin(p.x * 7.1 + p.y * 6.7 + puff.y * 16.4) * cos(p.y * 6.2 - p.x * 4.1);
          float d = dot(p, p);
          float alpha = (1.0 - smoothstep(0.24, 1.0, d)) * exp(-d * 1.5) * (0.78 + 0.18 * swirl) * puff.x;
          gl_FragColor = vec4(tint, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    }));
    this.points.name = 'World-space chimney smoke';
    this.points.renderOrder = 4;
    this.points.frustumCulled = false;
  }

  update(elapsed: number, wind: WindField, haze: Color, density: number, lens?: ParticleLens) {
    const u = this.uniforms;
    u.time.value = elapsed;
    u.windDirection.value.fromArray(wind.direction);
    u.windStrength.value = wind.strength;
    u.haze.value.copy(haze);
    u.density.value = density;
    if (lens) u.bufferHeight.value = lens.height;
  }
}
