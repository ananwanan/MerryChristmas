import {
  AdditiveBlending, BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NormalBlending, ShaderMaterial,
  Vector2, type IUniform,
} from 'three';
import type { ResourceManager } from '../resources/ResourceManager';
import { particleData, type ParticleKind } from './ParticleData';
import { particleFragment } from './ParticleShaders';

export class ParticleEmitter {
  readonly geometry: InstancedBufferGeometry;
  readonly material: ShaderMaterial;
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  readonly uniforms: Record<string, IUniform>;

  constructor(owner: ResourceManager, kind: ParticleKind, readonly capacity: number, seed: number,
    vertexShader: string, defines: Record<string, number | string>, uniforms: Record<string, IUniform>) {
    const geometry = this.geometry = owner.own(new InstancedBufferGeometry());
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    const data = particleData(seed, kind, capacity);
    geometry.setAttribute('phase', new InstancedBufferAttribute(data.phase, 4));
    geometry.setAttribute('shape', new InstancedBufferAttribute(data.shape, 4));
    geometry.instanceCount = 0;
    this.uniforms = {
      ...uniforms, time: { value: 0 }, detail: { value: 0 }, windDirection: { value: new Vector2() },
      windStrength: { value: 0 }, bufferHeight: { value: 1 }, lensFocus: { value: 1 }, lensAperture: { value: 0 },
      lensBlur: { value: 0 }, debugView: { value: 0 }, debugFar: { value: 20 },
    };
    const snowy = kind === 'near' || kind === 'mid' || kind === 'far';
    this.material = owner.own(new ShaderMaterial({
      vertexShader, fragmentShader: particleFragment, uniforms: this.uniforms, defines,
      transparent: true, blending: snowy ? NormalBlending : AdditiveBlending, depthWrite: false,
    }));
    this.mesh = new Mesh(geometry, this.material);
    this.mesh.name = 'Particles: ' + kind;
    this.mesh.frustumCulled = false; // Vertex shader places particles independently of the quad geometry.
    this.mesh.renderOrder = snowy ? 12 + ['far', 'mid', 'near'].indexOf(kind) : 11;
    this.mesh.visible = false;
  }

  submit(count: number) {
    this.geometry.instanceCount = Math.max(0, Math.min(this.capacity, count));
    this.mesh.visible = this.geometry.instanceCount > 0;
  }
}
