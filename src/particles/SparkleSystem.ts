import type { IUniform } from 'three';
import type { ResourceManager } from '../resources/ResourceManager';
import { ParticleEmitter } from './ParticleEmitter';
import { magicVertex } from './ParticleShaders';

export class SparkleSystem extends ParticleEmitter {
  constructor(owner: ResourceManager, capacity: number, seed: number, path: Record<string, IUniform>) {
    super(owner, 'sparkles', capacity, seed, magicVertex, {}, path);
  }
}
