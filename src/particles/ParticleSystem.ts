import {
  Box3Helper, BufferGeometry, DataTexture, FloatType, Group, Line, LineBasicMaterial, RGBAFormat, Vector3, type FogExp2, type Object3D,
} from 'three';
import { ResourceManager } from '../resources/ResourceManager';
import { treeShapeKey } from '../scene/tree/TreeConfig';
import type { TreeModel } from '../scene/tree/TreeModel';
import { qualityPresets } from '../settings/QualityPreset';
import type { Settings } from '../settings/SettingsManager';
import { particleKinds, type ParticleKind } from './ParticleData';
import { ParticleEmitter } from './ParticleEmitter';
import { magicVertex } from './ParticleShaders';
import { RibbonPath } from './RibbonPath';
import { SnowSystem } from './SnowSystem';
import { treeSnowVolumes, type EnvironmentSnow } from './SnowVolume';
import { SparkleSystem } from './SparkleSystem';
import { WindField } from './WindField';

export interface ParticleLens {
  readonly focus: number;
  readonly aperture: number;
  readonly blurPixels: number;
  readonly height: number;
}

interface EmitterSource {
  shape: string;
  model: TreeModel;
  path: RibbonPath;
  volumes: ReturnType<typeof treeSnowVolumes>;
}

class Graphics {
  readonly group = new Group();
  readonly snow: SnowSystem;
  readonly emitters: Record<ParticleKind, ParticleEmitter>;
  private overlay?: ResourceManager;
  private readonly owner = new ResourceManager();

  constructor(private readonly source: EmitterSource) {
    try {
      const { model, path, volumes } = source;
      const capacity = qualityPresets.Ultra.particles;
      const seed = model.config.seed;
      const texture = this.owner.own(new DataTexture(path.samples, path.count, 1, RGBAFormat, FloatType));
      texture.name = 'Crown ribbon coordinates';
      texture.needsUpdate = true;
      // Both magical emitters borrow the same texture and path uniforms.
      const uniforms = {
        ribbonPath: { value: texture }, topAnchor: { value: model.topAnchor },
        scale: { value: model.height / 4.5 }, intensity: { value: 1 }, coverage: { value: 1 },
        pathSamples: { value: path.count }, pathStride: { value: 1 },
      };
      this.snow = new SnowSystem(this.owner, seed, capacity, volumes);
      this.emitters = {
        ribbon: new ParticleEmitter(this.owner, 'ribbon', capacity.ribbon, seed, magicVertex, { RIBBON: 1 }, uniforms),
        sparkles: new SparkleSystem(this.owner, capacity.sparkles, seed, uniforms),
        ...this.snow.emitters,
      };
      this.group.name = 'GPU particles';
      for (const kind of particleKinds) this.group.add(this.emitters[kind].mesh);
    } catch (error) {
      this.owner.dispose();
      throw error;
    }
  }

  debugVolumes(show: boolean, wind: WindField) {
    if (!show) {
      this.overlay?.dispose();
      this.overlay = undefined;
      return;
    }
    if (this.overlay) return;
    const owner = this.overlay = new ResourceManager();
    const group = new Group();
    group.name = 'Particle emitter volumes';
    this.group.add(group);
    owner.defer(() => group.removeFromParent());
    const { path, model, volumes } = this.source;
    const line = (points: Vector3[], color: number) => {
      const geometry = owner.own(new BufferGeometry().setFromPoints(points));
      const material = owner.own(new LineBasicMaterial({ color, depthTest: false, toneMapped: false }));
      const line = new Line(geometry, material);
      line.renderOrder = 20;
      group.add(line);
    };
    const points = Array.from({ length: path.count }, (_, i) => path.point(i / (path.count - 1)));
    line(points, 0xffb957);
    const boxes = [[model.bounds, 0xc69a60], [volumes.far.bounds, 0x6c77b4], [volumes.mid.bounds, 0x6badff],
      [volumes.near.bounds, 0x84dbfb]] as const;
    for (const [bounds, color] of boxes) group.add(owner.own(new Box3Helper(bounds, color)));
    const start = model.basePosition.add(new Vector3(0, 0.15, 0));
    const vector = new Vector3(wind.direction[0], 0, wind.direction[1]).multiplyScalar(wind.strength * 1.7);
    const tip = start.clone().add(vector);
    const shoulder = tip.clone().addScaledVector(vector, -0.22);
    const side = new Vector3(-vector.z, 0, vector.x).multiplyScalar(0.13);
    line([start, tip, shoulder.clone().add(side), tip, shoulder.sub(side)], 0x94ffc1);
  }

  updateWindOverlay(wind: WindField) {
    if (!this.overlay) return;
    this.debugVolumes(false, wind);
    this.debugVolumes(true, wind);
  }

  dispose() {
    this.group.removeFromParent();
    this.overlay?.dispose();
    this.overlay = undefined;
    this.owner.dispose();
  }
}

export class ParticleSystem {
  private source?: EmitterSource;
  private graphics?: Graphics;
  private settings?: Readonly<Settings>;
  private fog?: FogExp2;
  private lost = false;
  private disposed = false;
  private time = 0;
  readonly wind = new WindField();
  private environment?: EnvironmentSnow;

  constructor(private readonly parent: Object3D) {}

  get continuous() {
    return this.settings !== undefined && this.settings.particleSpeed > 0 && this.drawCalls > 0;
  }

  get ribbon() { return this.source?.path; }

  replaceTree(model: TreeModel) {
    const shape = treeShapeKey(model.config);
    if (this.disposed || this.source?.shape === shape) return;
    const source = {
      shape, model, path: new RibbonPath(model),
      volumes: treeSnowVolumes(model.basePosition, model.height, model.maximumCrownRadius),
    };
    const previous = this.graphics;
    const graphics = this.lost ? undefined : new Graphics(source);
    if (graphics) this.parent.add(graphics.group);
    this.source = source;
    this.graphics = graphics;
    previous?.dispose();
    this.applySettings();
  }

  configure(settings: Readonly<Settings>, fog: FogExp2, environment?: EnvironmentSnow) {
    const oldStrength = this.wind.strength;
    this.settings = settings;
    this.fog = fog;
    this.environment = environment;
    this.wind.configure(settings.windStrength);
    this.applySettings();
    if (oldStrength !== this.wind.strength) this.graphics?.updateWindOverlay(this.wind);
  }

  private applySettings() {
    const { graphics, settings, fog } = this;
    if (!graphics || !settings || !fog) return;
    const budget = qualityPresets[settings.quality].particles;
    const show = settings.particlesEnabled && settings.renderView === 'beauty';
    const mode = settings.debug ? settings.particleView : 'beauty';
    const debug = { beauty: 0, volumes: 0, color: 1, alpha: 2, depth: 3 }[mode];
    for (const kind of particleKinds) {
      const batch = graphics.emitters[kind];
      const enabled = show && (kind === 'ribbon' ? settings.magicRibbonEnabled && settings.magicIntensity > 0 :
        kind === 'sparkles' ? settings.sparklesEnabled && settings.magicIntensity > 0 : settings.snowEnabled);
      const density = kind === 'ribbon' || kind === 'sparkles' ? 1 : settings.snowDensity;
      batch.submit(enabled ? Math.round(budget[kind] * density) : 0);
      const { uniforms } = batch;
      uniforms.detail.value = budget.detail;
      uniforms.windDirection.value.fromArray(this.wind.direction);
      uniforms.windStrength.value = this.wind.strength;
      uniforms.debugView.value = debug;
      if (uniforms.ribbonPath) {
        uniforms.pathSamples.value = budget.pathSamples;
        uniforms.pathStride.value = 512 / (budget.pathSamples - 1);
        uniforms.intensity.value = settings.magicIntensity;
      }
    }
    graphics.snow.configureFog(fog);
    graphics.snow.configureEnvironment(this.environment);
    graphics.debugVolumes(mode === 'volumes' && settings.renderView === 'beauty', this.wind);
  }

  update(elapsed: number, lens?: ParticleLens, film?: { ribbon: number; ribbonCoverage: number; snow: number }) {
    if (!this.settings || !this.graphics) return;
    const seconds = elapsed * this.settings.particleSpeed;
    this.time = Number.isFinite(Math.fround(seconds)) ? seconds : 0;
    if (this.drawCalls === 0 && !film) return;
    for (const kind of particleKinds) {
      const batch = this.graphics.emitters[kind];
      const { uniforms } = batch;
      uniforms.time.value = this.time;
      if (uniforms.ribbonPath) {
        uniforms.intensity.value = this.settings.magicIntensity * (film?.ribbon ?? 1);
        uniforms.coverage.value = film?.ribbonCoverage ?? 1;
      } else {
        const settings = this.settings;
        const density = settings.particlesEnabled && settings.snowEnabled && settings.renderView === 'beauty'
          ? settings.snowDensity * (film?.snow ?? 1) : 0;
        batch.submit(Math.round(qualityPresets[settings.quality].particles[kind] * density));
      }
      if (!lens) continue;
      uniforms.bufferHeight.value = lens.height;
      uniforms.lensFocus.value = lens.focus;
      uniforms.lensAperture.value = lens.aperture;
      uniforms.lensBlur.value = lens.blurPixels;
    }
  }

  private get drawCalls() {
    const batches = this.graphics?.emitters;
    return batches ? particleKinds.reduce((count, kind) => count + Number(batches[kind].mesh.visible), 0) : 0;
  }

  get statistics() {
    const batches = this.graphics?.emitters;
    const counts = (read: (batch: ParticleEmitter) => number) => ({
      ribbon: batches ? read(batches.ribbon) : 0, sparkles: batches ? read(batches.sparkles) : 0,
      far: batches ? read(batches.far) : 0, mid: batches ? read(batches.mid) : 0, near: batches ? read(batches.near) : 0,
    });
    const budget = this.settings && qualityPresets[this.settings.quality].particles;
    return {
      allocated: counts((batch) => batch.capacity), submitted: counts((batch) => batch.geometry.instanceCount),
      visible: null, drawCalls: this.drawCalls, pathSamples: this.source && budget ? budget.pathSamples : 0,
      time: this.time, wind: this.wind.strength, quality: this.settings?.quality,
      active: this.drawCalls > 0, state: this.lost ? 'Context lost' : !batches ? 'Waiting for tree' :
        this.drawCalls === 0 ? 'Disabled' : this.continuous ? 'Active' : 'Static',
    };
  }

  releaseGraphics() {
    if (this.lost || this.disposed) return;
    this.lost = true;
    this.graphics?.dispose();
    this.graphics = undefined;
  }

  restore() {
    if (!this.lost || this.disposed) return;
    if (this.source) {
      const graphics = new Graphics(this.source);
      this.parent.add(graphics.group);
      this.graphics = graphics;
    }
    this.lost = false;
    this.applySettings();
  }

  dispose() {
    if (this.disposed) return;
    this.releaseGraphics();
    this.source = undefined;
    this.disposed = true;
  }
}
