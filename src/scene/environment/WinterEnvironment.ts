import { DataTexture, FloatType, Group, RedFormat, type FogExp2, type Object3D, type PerspectiveCamera, type Scene } from 'three';
import type { CameraProfile } from '../../camera/CameraManager';
import type { ParticleLens } from '../../particles/ParticleSystem';
import type { EnvironmentSnow } from '../../particles/SnowVolume';
import type { WindField } from '../../particles/WindField';
import { lightingPresets } from '../../renderer/lighting/LightingPreset';
import { MaterialLibrary } from '../../renderer/materials/MaterialLibrary';
import { ResourceManager } from '../../resources/ResourceManager';
import { qualityPresets } from '../../settings/QualityPreset';
import type { Settings } from '../../settings/SettingsManager';
import type { DiagnosticRow } from '../SceneManager';
import { ChimneySmoke } from './ChimneySmoke';
import { Cottage, cottageDimensions } from './Cottage';
import { environmentCamera } from './EnvironmentCamera';
import { defaultEnvironmentConfig, environmentConfig, type EnvironmentConfig } from './EnvironmentConfig';
import { EnvironmentLayout } from './EnvironmentLayout';
import { Forest } from './Forest';
import { makeLanterns } from './Lanterns';
import { makeMountains } from './Mountains';
import { makeSnowTerrain } from './SnowTerrain';
import { WinterSky } from './WinterSky';

class EnvironmentGraphics {
  private readonly owner = new ResourceManager();
  readonly group = new Group();
  readonly library: MaterialLibrary;
  readonly ground;
  readonly mountains;
  readonly forest;
  readonly cottage;
  readonly sky;
  readonly smoke;
  readonly lanterns;
  readonly snow: EnvironmentSnow;
  readonly buildMs: number;

  constructor(layout: EnvironmentLayout, config: EnvironmentConfig, anisotropy: number) {
    const started = performance.now();
    try {
      const q = qualityPresets[config.quality].environment;
      const library = this.library = new MaterialLibrary(this.owner, anisotropy);
      this.ground = makeSnowTerrain(this.owner, library, layout, q.terrainResolution);
      this.mountains = makeMountains(this.owner, library, config.seed, Math.min(113, config.terrainSize * 0.55));
      this.forest = new Forest(this.owner, library, layout, q);
      this.cottage = new Cottage(this.owner, library, layout, q.cottageDetail);
      this.sky = new WinterSky(this.owner, library, config.seed, q.stars);
      this.smoke = new ChimneySmoke(this.owner, library, this.cottage.smokeOrigin, config.seed, q.smoke);
      this.lanterns = makeLanterns(this.owner, library, layout);
      const size = 192, range = 72;
      const samples = new Float32Array(size * size);
      for (let z = 0; z < size; z++) for (let x = 0; x < size; x++) {
        samples[z * size + x] = layout.terrain.heightAt((x / (size - 1) * 2 - 1) * range, (z / (size - 1) * 2 - 1) * range);
      }
      const texture = this.owner.own(new DataTexture(samples, size, size, RedFormat, FloatType));
      texture.name = 'Snowfall terrain heights (meters)';
      texture.needsUpdate = true;
      this.snow = {
        texture, range, terrain: true, cottage: true, seed: config.seed,
        houseTransform: this.cottage.worldToLocal,
        houseRoof: [cottageDimensions.overhang, 2.96, this.cottage.group.position.y + cottageDimensions.ridge + 0.23,
          (cottageDimensions.ridge - cottageDimensions.eave) / cottageDimensions.overhang],
      };
      this.group.name = 'Winter environment';
      this.group.add(this.sky.dome, this.sky.stars, this.mountains, this.ground, this.forest.group, this.cottage.group,
        this.lanterns.group, this.smoke.points);
      this.buildMs = performance.now() - started;
    } catch (error) {
      this.owner.dispose();
      throw error;
    }
  }

  configure(config: EnvironmentConfig, settings: Readonly<Settings>) {
    const q = qualityPresets[config.quality].environment;
    this.library.setView(settings.renderView);
    this.ground.visible = settings.terrainEnabled;
    this.ground.material.wireframe = settings.debug && settings.terrainWireframe;
    this.forest.group.visible = settings.forestEnabled;
    this.forest.configure(settings.debug && settings.forestLodDebug, settings.debug && settings.forestBounds);
    this.cottage.configure(config.cottageEnabled, settings.cottageLighting, config.cottageWindowIntensity);
    this.smoke.points.visible = config.cottageEnabled && config.smokeEnabled && settings.renderView === 'beauty';
    this.lanterns.group.visible = config.lanternsEnabled;
    this.sky.configure(config, settings.lightingPreset, q.auroraLayers);
    this.snow.terrain = settings.terrainEnabled;
    this.snow.cottage = config.cottageEnabled;
  }

  dispose() {
    this.group.removeFromParent();
    this.owner.dispose();
  }
}

export class WinterEnvironment {
  private config: EnvironmentConfig = defaultEnvironmentConfig;
  private override: Partial<EnvironmentConfig> = {};
  private graphics?: EnvironmentGraphics;
  private logical?: EnvironmentLayout;
  private settings?: Readonly<Settings>;
  private key = '';
  private layoutMs = 0;
  private lost = false;
  private readonly selection = new Set<Object3D>();

  constructor(private readonly scene: Scene, private readonly anisotropy: number) {}

  get layout() { return this.logical; }
  get hearthPosition() {
    const cottage = this.graphics?.cottage.group;
    return this.enabled && cottage?.visible ? cottage.position : undefined;
  }

  *pickables(): IterableIterator<Object3D> {
    if (!this.enabled) return;
    if (this.graphics?.cottage.group.visible) yield this.graphics.cottage.group;
    if (this.graphics?.lanterns.group.visible) yield this.graphics.lanterns.group;
    yield* this.selection;
  }

  registerPickable(object: Object3D) {
    this.selection.add(object);
    return () => this.selection.delete(object);
  }
  get snow() { return this.graphics?.group.visible ? this.graphics.snow : undefined; }
  get enabled() { return this.settings?.environmentEnabled ?? true; }
  get continuous() {
    return this.enabled && (this.config.starsEnabled || this.config.cloudCoverage > 0 ||
      (this.config.auroraEnabled && this.config.auroraSpeed > 0) ||
      (this.config.cottageEnabled && this.config.smokeEnabled && (this.settings?.particleSpeed ?? 0) > 0));
  }

  initialize(settings: Readonly<Settings>) { this.configure(settings); }

  configure(settings: Readonly<Settings>, force = false) {
    const config = environmentConfig({
      ...this.override,
      quality: settings.quality, seed: this.override.seed ?? settings.environmentSeed,
      cottageEnabled: this.override.cottageEnabled ?? settings.cottageEnabled,
      cottageWindowIntensity: this.override.cottageWindowIntensity ?? settings.cottageWindowIntensity,
      smokeEnabled: this.override.smokeEnabled ?? settings.chimneySmoke,
      starsEnabled: this.override.starsEnabled ?? settings.starsEnabled,
      moonEnabled: this.override.moonEnabled ?? settings.moonEnabled,
      auroraEnabled: this.override.auroraEnabled ?? settings.auroraEnabled,
      auroraIntensity: this.override.auroraIntensity ?? settings.auroraIntensity,
      cloudCoverage: settings.cloudEnabled ? this.override.cloudCoverage ?? defaultEnvironmentConfig.cloudCoverage : 0,
      fogDensity: this.override.fogDensity ?? settings.fogDensity,
      lanternsEnabled: this.override.lanternsEnabled ?? settings.lanternsEnabled,
    });
    const key = JSON.stringify([config.seed, config.terrainSize, config.terrainDetail, config.terrainRoughness, config.snowDepth,
      config.snowCoverage, config.forestDensity, config.forestDistance, config.forestScaleVariation,
      config.cottagePosition, config.cottageRotation]);
    const changed = force || key !== this.key;
    const viewChanged = changed || this.settings?.environmentEnabled !== settings.environmentEnabled ||
      this.config.cottageEnabled !== config.cottageEnabled || this.config.terrainSize !== config.terrainSize;
    if (!this.lost && settings.environmentEnabled && (!this.graphics || changed || config.quality !== this.config.quality)) {
      const started = performance.now();
      const next = !this.logical || changed ? new EnvironmentLayout(config) : this.logical;
      this.layoutMs = performance.now() - started;
      const replacement = new EnvironmentGraphics(next, config, this.anisotropy);
      this.scene.add(replacement.group);
      const previous = this.graphics;
      this.logical = next;
      this.graphics = replacement;
      this.key = key;
      previous?.dispose();
    }
    this.settings = settings;
    this.config = config;
    if (this.graphics) {
      this.graphics.group.visible = settings.environmentEnabled;
      this.graphics.configure(config, settings);
    }
    return viewChanged;
  }

  regenerate(patch: Partial<EnvironmentConfig>, force: boolean) {
    const previous = this.override;
    this.override = { ...previous, ...patch };
    try { return this.settings ? this.configure(this.settings, force) : false; }
    catch (error) {
      this.override = previous;
      throw error;
    }
  }

  camera(tree: CameraProfile) {
    return this.enabled && this.logical ? environmentCamera(this.logical, tree, this.config.cottageEnabled) : tree;
  }

  atmosphere(fog: FogExp2) {
    if (!this.enabled || !this.settings) return;
    fog.color.set(lightingPresets[this.settings.lightingPreset].sky).multiplyScalar(0.8);
    fog.density = this.config.fogDensity;
  }

  update(elapsed: number, wind: WindField, fog: FogExp2, camera?: PerspectiveCamera, lens?: ParticleLens,
    film?: { windows: number; lanterns: number; aurora: number }) {
    if (!this.enabled || !this.graphics) return;
    const time = Number.isFinite(Math.fround(elapsed)) ? elapsed : 0;
    if (camera) {
      this.graphics.sky.update(camera, time, film?.aurora);
      this.graphics.forest.update(camera);
    }
    if (this.settings) this.graphics.cottage.configure(this.config.cottageEnabled, this.settings.cottageLighting,
      this.config.cottageWindowIntensity * (film?.windows ?? 1));
    this.graphics.lanterns.sample(film?.lanterns ?? 1);
    const smokeTime = time * (this.settings?.particleSpeed ?? 1);
    this.graphics.smoke.update(smokeTime, wind, fog.color, fog.density, lens);
  }

  get statistics() {
    const graphics = this.enabled ? this.graphics : undefined;
    return {
      enabled: this.enabled, seed: this.config.seed, signature: this.logical?.signature, quality: this.config.quality,
      logicalTrees: this.logical?.trees.length ?? 0, forestInstances: graphics?.forest.available ?? 0,
      forestLod: graphics?.forest.counts.slice() ?? [0, 0, 0], terrainChunks: Number(graphics?.ground.visible ?? false),
      smokePoints: graphics?.smoke.points.visible ? graphics.smoke.points.geometry.getAttribute('position').count : 0,
      terrainTexture: graphics ? graphics.snow.texture.image.width : 0,
      layoutMs: this.layoutMs, assemblyMs: this.graphics?.buildMs ?? 0,
    };
  }

  diagnostics(): DiagnosticRow[] {
    const stats = this.statistics;
    return [
      ['Environment seed / signature', stats.enabled ? stats.seed + ' / ' + stats.signature : 'Tree Only'],
      ['Forest instances / layout', stats.forestInstances + ' / ' + stats.logicalTrees],
      ['Forest LOD regions · trees', stats.forestLod.join(' / ')],
      ['Terrain chunks / heightmap', stats.terrainChunks + ' / ' + stats.terrainTexture + ' px'],
      ['Smoke points / draw', stats.smokePoints + ' / ' + Number(stats.smokePoints > 0)],
      ['Environment layout / assembly', stats.layoutMs.toFixed(1) + ' / ' + stats.assemblyMs.toFixed(1) + ' ms'],
    ];
  }

  releaseGraphics() {
    this.lost = true;
    this.graphics?.dispose();
    this.graphics = undefined;
  }

  restore() {
    this.lost = false;
    if (this.settings) this.configure(this.settings);
  }

  dispose() {
    this.releaseGraphics();
    this.logical = undefined;
    this.settings = undefined;
    this.selection.clear();
  }
}
