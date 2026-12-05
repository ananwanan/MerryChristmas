import {
  BackSide, Color, Float32BufferAttribute, FogExp2, MathUtils, Mesh, PlaneGeometry, Scene, SphereGeometry, type PerspectiveCamera,
} from 'three';
import { ParticleSystem, type ParticleLens } from '../../particles/ParticleSystem';
import type { CameraProfile } from '../../camera/CameraManager';
import { Lighting } from '../../renderer/lighting/Lighting';
import { lightingPresets, type LightingPreset } from '../../renderer/lighting/LightingPreset';
import { MaterialLibrary } from '../../renderer/materials/MaterialLibrary';
import { snowMaterial } from '../../renderer/materials/SnowMaterial';
import type { Renderer } from '../../renderer/Renderer';
import { ResourceManager } from '../../resources/ResourceManager';
import { qualityPresets } from '../../settings/QualityPreset';
import type { Settings } from '../../settings/SettingsManager';
import type { DiagnosticRow, SceneEvents, SceneModule } from '../SceneManager';
import { ChristmasTree } from './ChristmasTree';
import { createTreeCamera } from './TreeCamera';
import { defaultTreeConfig, treeConfig, treeShapeKey, type TreeConfig } from './TreeConfig';
import { defaultTreeDebug, type TreeDebugOptions } from './TreeDebug';
import { createTreeMaterials } from './TreeMaterials';
import type { TreeMeshData } from './TreeMeshData';
import type { TreeBuildRequest, TreeBuildResult } from './tree.worker';

const night = lightingPresets['Winter Night'].sky;
type Build = Pick<TreeBuildRequest, 'config' | 'force'>;

export class ChristmasTreeScene implements SceneModule {
  readonly id = 'tree';
  readonly scene = new Scene();
  private readonly owner = new ResourceManager();
  readonly particles = this.owner.own(new ParticleSystem(this.scene));
  readonly lighting: Lighting;
  private readonly surfaces: MaterialLibrary;
  private sky?: SphereGeometry;
  private lightStyle?: LightingPreset;
  private tree?: ChristmasTree;
  private materials?: ReturnType<typeof createTreeMaterials>;
  private profile?: CameraProfile;
  private debug: TreeDebugOptions = defaultTreeDebug;
  private config = defaultTreeConfig;
  private disposed = false;
  private worker?: Worker;
  private building?: Build;
  private queued?: Build;
  private pending?: { done: Promise<void>; resolve(): void; reject(error: unknown): void };

  constructor(renderer: Renderer, private readonly events: SceneEvents) {
    this.lighting = this.owner.own(new Lighting(renderer, this.scene));
    this.surfaces = new MaterialLibrary(this.owner, renderer.three.capabilities.getMaxAnisotropy());
  }

  get bounds() { return this.tree?.model.bounds; }
  get cameraProfile() { return this.profile; }
  get model() { return this.tree?.model; }
  get statistics() { return this.tree?.statistics; }
  get ready() { return this.tree !== undefined; }
  get continuous() { return this.particles.continuous; }

  initialize() {
    this.scene.background = new Color(night);
    this.scene.fog = new FogExp2(night, 0.049);
    this.materials = createTreeMaterials(this.surfaces);
    this.lighting.useFoliage(this.materials.foliage);
    this.makeGround();
    this.makeSky();
  }

  configure(settings: Readonly<Settings>) {
    const upcoming = this.queued?.config ?? this.building?.config ?? this.config;
    if ((!this.tree && !this.building) || settings.quality !== upcoming.quality) {
      void this.regenerate({ quality: settings.quality });
    }
    this.lighting.configure(settings, qualityPresets[settings.quality]);
    this.surfaces.setView(settings.renderView);
    this.updateSky(settings.lightingPreset);
    this.particles.configure(settings, this.scene.fog as FogExp2);
  }

  regenerate(patch: Partial<TreeConfig>, force = false) {
    if (this.disposed || !this.materials) throw new Error('Tree scene is unavailable');
    const requested = this.queued?.config ?? this.building?.config ?? this.config;
    const config = treeConfig({ ...requested, ...patch });
    if (!force && (this.tree || this.pending) && JSON.stringify(config) === JSON.stringify(requested)) return this.settled();
    if (!this.pending) {
      let resolve!: () => void;
      let reject!: (error: unknown) => void;
      const promise = new Promise<void>((onResolve, onReject) => { resolve = onResolve; reject = onReject; });
      // Scene failures also surface through the engine status for settings and UI callers.
      void promise.catch(() => {});
      this.pending = { done: promise, resolve, reject };
    }
    const result = this.pending.done;
    this.queued = { config, force: force || this.queued?.force === true };
    this.startBuild();
    return result;
  }

  settled() { return this.pending?.done ?? Promise.resolve(); }

  private startBuild() {
    if (!this.queued || this.building || this.disposed) return;
    const request = this.queued;
    this.queued = undefined;
    this.building = request;
    try {
      if (!this.worker) {
        this.worker = new Worker(new URL('./tree.worker.ts', import.meta.url), { type: 'module' });
        this.worker.onmessage = ({ data }: MessageEvent<TreeBuildResult>) => {
          if (this.disposed) return;
          this.building = undefined;
          if (this.queued) {
            this.startBuild();
            return;
          }
          if ('error' in data) {
            this.failBuild(new Error(data.error));
            return;
          }
          try {
            this.installTree(data.data);
            const pending = this.pending;
            this.pending = undefined;
            pending?.resolve();
          } catch (error) { this.failBuild(error); }
        };
        this.worker.onerror = (event) => {
          if (this.disposed) return;
          this.worker?.terminate();
          this.worker = undefined;
          this.failBuild(new Error(event.message || 'Tree generation worker stopped'));
        };
      }
      const includeModel = !this.tree || treeShapeKey(this.config) !== treeShapeKey(request.config);
      this.worker.postMessage({ ...request, includeModel } satisfies TreeBuildRequest);
    } catch (error) { this.failBuild(error); }
  }

  private failBuild(error: unknown) {
    this.pending?.reject(error);
    this.pending = this.building = this.queued = undefined;
    this.events.failed(this, error);
  }

  private installTree(data: TreeMeshData) {
    const config = data.config;
    const previous = this.tree;
    const sameShape = previous !== undefined && treeShapeKey(this.config) === treeShapeKey(config);
    const refit = !sameShape || config.snowCoverage !== this.config.snowCoverage || config.snowThickness !== this.config.snowThickness;
    const next = new ChristmasTree(data, this.materials!, sameShape ? previous.model : undefined);
    try {
      next.configureDebug(this.debug);
      const profile = refit ? createTreeCamera(next) : this.profile;
      // Preserve the current scene if any part of the replacement fails to build.
      this.particles.replaceTree(next.model);
      this.scene.add(next.group);
      this.tree = next;
      this.profile = profile;
      this.config = config;
    } catch (error) {
      next.dispose();
      throw error;
    }
    previous?.dispose();
    if (refit) this.lighting.fit(next.model.bounds);
    this.lighting.invalidateShadows();
    this.events.changed(this, refit);
  }

  setDebug(patch: Partial<TreeDebugOptions>) {
    this.debug = { ...this.debug, ...patch };
    this.tree?.configureDebug(this.debug);
    this.lighting.invalidateShadows();
  }

  update(_delta: number, elapsed: number, camera?: PerspectiveCamera, lens?: ParticleLens) {
    this.particles.update(elapsed, lens);
    if (camera && this.tree?.update(camera)) this.lighting.invalidateShadows();
    this.lighting.updateShadowCount();
  }

  diagnostics(): DiagnosticRow[] {
    const stats = this.statistics;
    if (!stats) return [];
    return [
      ['Tree seed', String(stats.seed)],
      ['Tree height / width', stats.height.toFixed(2) + ' / ' + stats.width.toFixed(2) + ' m'],
      ['Branches by level', [stats.primary, stats.secondary, stats.tertiary].join(' / ')],
      ['Needles drawn / built / logical', [stats.renderedNeedles, stats.generatedNeedles, stats.logicalNeedles].map((n) => n.toLocaleString()).join(' / ')],
      ['Snow patches / anchors', stats.snowPatches + ' / ' + stats.attachments],
      ['Visible batches / near / far', stats.visibleBatches + ' / ' + stats.closeBatches + ' / ' + stats.farBatches],
      ['Worker generation / main assembly', stats.generationMs.toFixed(1) + ' / ' + stats.assemblyMs.toFixed(1) + ' ms'],
      ['Tree signature', stats.signature],
      ...this.particleDiagnostics(),
    ];
  }

  private particleDiagnostics(): DiagnosticRow[] {
    const { allocated, submitted, drawCalls, pathSamples, time, wind, quality, state } = this.particles.statistics;
    const count = (kind: keyof typeof allocated) => submitted[kind] + ' / ' + allocated[kind];
    return [
      ['Particles · submitted / capacity', quality + ' · ' + state],
      ['Ribbon / path samples', count('ribbon') + ' · ' + pathSamples],
      ['Sparkles', count('sparkles')],
      ['Snow far / mid / near', [count('far'), count('mid'), count('near')].join(' · ')],
      ['Particle draws / GPU visible', drawCalls + ' / N/A'],
      ['Particle time / wind', time.toFixed(2) + ' s / ' + wind.toFixed(2)],
    ];
  }

  restore() {
    this.particles.restore();
    this.lighting.invalidateShadows();
  }

  releaseGraphics() {
    this.particles.releaseGraphics();
    this.lighting.releaseGraphics();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.worker?.terminate();
    this.worker = undefined;
    this.pending?.reject(new DOMException('Tree scene disposed', 'AbortError'));
    this.pending = this.building = this.queued = undefined;
    this.tree?.dispose();
    this.tree = undefined;
    this.scene.clear();
    this.owner.dispose();
  }

  private makeGround() {
    const geometry = this.owner.own(new PlaneGeometry(96, 96, 148, 148));
    geometry.rotateX(-Math.PI / 2);
    const position = geometry.getAttribute('position');
    const uv = geometry.getAttribute('uv');
    const colors: number[] = [];
    const base = new Color('#7186a0');
    const pool = new Color('#a1b4c7');
    const color = new Color();
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), z = position.getZ(i);
      const distance = Math.hypot(x, z);
      const noise = Math.sin(x * 1.41 + z * 0.42) * Math.cos(z * 1.58 - x * 0.36);
      const rolling = Math.cos(x * 0.46 - z * 0.20) * Math.sin(z * 0.49 + x * 0.27);
      const ground = -0.023 + (1 - Math.exp(-distance * 0.56)) * (noise * 0.028 + rolling * 0.09);
      position.setY(i, ground);
      uv.setXY(i, x * 1.16, z * 1.16);
      const illumination = Math.exp(-(x * x * 0.62 + z * z * 0.32) * 0.14);
      const contact = 0.18 * Math.exp(-distance * distance * 1.8) + 0.17 * Math.exp(-distance * distance * 0.26);
      color.copy(base).lerp(pool, illumination).multiplyScalar(1 - contact + noise * 0.065);
      colors.push(color.r, color.g, color.b);
    }
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    const material = snowMaterial(this.surfaces, 'ground');
    const ground = new Mesh(geometry, material);
    ground.receiveShadow = true;
    this.scene.add(ground);
  }

  private makeSky() {
    const geometry = this.sky = this.owner.own(new SphereGeometry(142, 32, 32));
    geometry.setAttribute('color', new Float32BufferAttribute(new Float32Array(geometry.getAttribute('position').count * 3), 3));
    this.scene.add(new Mesh(geometry, this.surfaces.basic({
      vertexColors: true, side: BackSide, fog: false, toneMapped: false, depthWrite: false,
    })));
    this.updateSky('Winter Night');
  }

  private updateSky(style: LightingPreset) {
    if (!this.sky || this.lightStyle === style) return;
    this.lightStyle = style;
    const preset = lightingPresets[style];
    const horizon = new Color(preset.sky);
    const zenith = new Color(preset.zenith);
    (this.scene.background as Color).copy(horizon);
    this.scene.fog!.color.copy(horizon);
    const positions = this.sky.getAttribute('position');
    const colors = this.sky.getAttribute('color');
    const color = new Color();
    for (let i = 0; i < positions.count; i++) {
      const height = positions.getY(i) / 142;
      color.copy(horizon).lerp(zenith, MathUtils.smoothstep(height, -0.07, 0.63));
      colors.setXYZ(i, color.r, color.g, color.b);
    }
    colors.needsUpdate = true;
  }
}
