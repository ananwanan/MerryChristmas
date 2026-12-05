import { Color, Vector3, Vector4, type FogExp2 } from 'three';
import type { ResourceManager } from '../resources/ResourceManager';
import { ParticleEmitter } from './ParticleEmitter';
import { snowVertex } from './ParticleShaders';
import type { EnvironmentSnow, SnowLayer, SnowVolume } from './SnowVolume';

export const snowLayers = ['far', 'mid', 'near'] as const;

const styles = {
  far:  { speed: 0.74, response: 1.24, size: 0.031, min: 9, enter: 14, leave: 29, max: 48, alpha: 0.47, softness: 0.40, crystal: 1, pixels: 5 },
  mid:  { speed: 1.00, response: 1.02, size: 0.012, min: 1.7, enter: 3.4, leave: 14, max: 23, alpha: 0.68, softness: 0.20, crystal: 0.91, pixels: 11 },
  near: { speed: 1.19, response: 0.91, size: 0.019, min: 0.24, enter: 0.76, leave: 2.25, max: 4.25, alpha: 0.52, softness: 0.88, crystal: 1, pixels: 30 },
} as const;

const ice = new Color('#d3e4ff');

export class SnowSystem {
  readonly emitters: Record<SnowLayer, ParticleEmitter>;

  constructor(owner: ResourceManager, seed: number, capacity: Readonly<Record<SnowLayer, number>>,
    volumes: Readonly<Record<SnowLayer, SnowVolume>>) {
    this.emitters = { far: make('far'), mid: make('mid'), near: make('near') };

    function make(layer: SnowLayer) {
      const style = styles[layer];
      const volume = volumes[layer];
      const decimal = (value: number) => value.toFixed(3);
      return new ParticleEmitter(owner, layer, capacity[layer], seed, snowVertex, {
        SNOW: 1, SPEED: decimal(style.speed), RESPONSE: decimal(style.response), SIZE: decimal(style.size),
        MIN_DISTANCE: decimal(style.min), ENTER_DISTANCE: decimal(style.enter), LEAVE_DISTANCE: decimal(style.leave),
        MAX_DISTANCE: decimal(style.max), OPACITY: decimal(style.alpha), SOFTNESS: decimal(style.softness),
        CRYSTAL: decimal(style.crystal), MAX_PIXELS: decimal(style.pixels),
      }, {
        volumeMin: { value: volume.bounds.min }, volumeSize: { value: volume.bounds.getSize(new Vector3()) },
        floorHeight: { value: volume.floor }, snowLight: { value: ice.clone() }, snowFog: { value: new Color() },
        fogDensity: { value: 0 }, environmentSnow: { value: false },
        winterHeight: { value: null }, winterRange: { value: 1 }, winterSeed: { value: 0 },
        winterTerrain: { value: false }, winterHouse: { value: false },
        houseTransform: { value: new Vector4() }, houseRoof: { value: new Vector4() },
      });
    }
  }

  configureEnvironment(environment?: EnvironmentSnow) {
    for (const layer of snowLayers) {
      const u = this.emitters[layer].uniforms;
      u.environmentSnow.value = Boolean(environment);
      u.winterHeight.value = environment?.texture ?? null;
      if (!environment) continue;
      u.winterRange.value = environment.range;
      u.winterSeed.value = environment.seed % 65521;
      u.winterTerrain.value = environment.terrain;
      u.winterHouse.value = environment.cottage;
      u.houseTransform.value.fromArray(environment.houseTransform);
      u.houseRoof.value.fromArray(environment.houseRoof);
    }
  }

  configureFog(fog: FogExp2) {
    for (const layer of snowLayers) {
      const uniforms = this.emitters[layer].uniforms;
      uniforms.snowFog.value.copy(fog.color);
      uniforms.fogDensity.value = fog.density;
    }
  }
}
