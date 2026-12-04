import {
  BackSide, Color, Float32BufferAttribute, FogExp2, MathUtils, Mesh, PlaneGeometry, Scene, SphereGeometry, type PerspectiveCamera,
} from 'three';
import type { CameraProfile } from '../../camera/CameraManager';
import { Lighting } from '../../renderer/lighting/Lighting';
import { MaterialLibrary } from '../../renderer/materials/MaterialLibrary';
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

const night = '#203448';
type Build = Pick<TreeBuildRequest, 'config' | 'force'>;

export class ChristmasTreeScene implements SceneModule {
  readonly id = 'tree';
  readonly continuous = false;
  readonly scene = new Scene();
  private readonly owner = new ResourceManager();
  private readonly lighting: Lighting;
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
  }

  get bounds() { return this.tree?.model.bounds; }
  get cameraProfile() { return this.profile; }
  get model() { return this.tree?.model; }
  get statistics() { return this.tree?.statistics; }
  get ready() { return this.tree !== undefined; }

  initialize() {
    this.scene.background = new Color(night);
    this.scene.fog = new FogExp2(night, 0.049);
    const { lighting } = this;
    lighting.ambient.color.set('#d0dfee');
    lighting.ambient.groundColor.set('#87909b');
    lighting.ambient.intensity = 1.37;
    lighting.key.color.set('#edf3fe');
    lighting.key.position.set(-4.7, 7.9, 4.35);
    lighting.key.target.position.set(0, 1.9, 0);
    lighting.key.shadow.normalBias = 0.004;
    lighting.key.shadow.bias = -0.00019;
    lighting.key.shadow.autoUpdate = false;
    lighting.rim.position.set(1.1, 6.45, -3.8);
    lighting.rim.target.position.set(-0.15, 2.1, 0);
    lighting.rim.intensity = 64;
    lighting.rim.color.set('#bdd7ff');
    lighting.practical.position.set(3.9, 2.65, 2.7);
    lighting.practical.intensity = 30;
    lighting.practical.distance = 16;
    lighting.practical.color.set('#ffca8e');
    this.scene.environmentIntensity = 0.29;
    lighting.rebuildEnvironment();
    this.materials = createTreeMaterials(this.owner);
    this.makeGround();
    this.makeSky();
  }

  configure(settings: Readonly<Settings>) {
    const upcoming = this.queued?.config ?? this.building?.config ?? this.config;
    if ((!this.tree && !this.building) || settings.quality !== upcoming.quality) {
      void this.regenerate({ quality: settings.quality });
    }
    const hadShadow = this.lighting.key.castShadow;
    this.lighting.configure(qualityPresets[settings.quality], settings.keyIntensity, settings.shadows);
    if (!hadShadow || !this.lighting.key.shadow.map) this.lighting.key.shadow.needsUpdate = true;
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
      this.scene.add(next.group);
      this.tree = next;
      this.profile = profile;
      this.config = config;
    } catch (error) {
      next.dispose();
      throw error;
    }
    previous?.dispose();
    if (!sameShape) this.fitShadow();
    this.lighting.key.shadow.needsUpdate = true;
    this.events.changed(this, refit);
  }

  setDebug(patch: Partial<TreeDebugOptions>) {
    this.debug = { ...this.debug, ...patch };
    this.tree?.configureDebug(this.debug);
    this.lighting.key.shadow.needsUpdate = true;
  }

  update(_delta: number, _elapsed: number, camera?: PerspectiveCamera) {
    if (camera) this.tree?.update(camera);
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
    ];
  }

  restore() {
    this.lighting.rebuildEnvironment();
    this.lighting.key.shadow.needsUpdate = true;
  }

  releaseGraphics() { this.lighting.releaseGraphics(); }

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

  private fitShadow() {
    const { config } = this;
    const span = Math.max(config.height * 0.73, config.crownWidth * 1.15);
    const light = this.lighting.key;
    light.target.position.y = config.height * 0.45;
    light.position.set(-config.height * 1.05, config.height * 1.76, config.height * 0.97);
    Object.assign(light.shadow.camera, { left: -span, right: span, top: span, bottom: -span, far: config.height * 4.7 });
    light.shadow.camera.updateProjectionMatrix();
  }

  private makeGround() {
    const geometry = this.owner.own(new PlaneGeometry(96, 96, 148, 148));
    geometry.rotateX(-Math.PI / 2);
    const position = geometry.getAttribute('position');
    const colors: number[] = [];
    const base = new Color('#6d89a6');
    const pool = new Color('#9eb7cf');
    const color = new Color();
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), z = position.getZ(i);
      const distance = Math.hypot(x, z);
      const noise = Math.sin(x * 1.41 + z * 0.42) * Math.cos(z * 1.58 - x * 0.36);
      const rolling = Math.cos(x * 0.46 - z * 0.20) * Math.sin(z * 0.49 + x * 0.27);
      const ground = -0.023 + (1 - Math.exp(-distance * 0.56)) * (noise * 0.028 + rolling * 0.09);
      position.setY(i, ground);
      const illumination = Math.exp(-(x * x * 0.62 + z * z * 0.32) * 0.14);
      const contact = 0.18 * Math.exp(-distance * distance * 1.8) + 0.17 * Math.exp(-distance * distance * 0.26);
      color.copy(base).lerp(pool, illumination).multiplyScalar(1 - contact + noise * 0.065);
      colors.push(color.r, color.g, color.b);
    }
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    const material = new MaterialLibrary(this.owner).standard({ roughness: 0.93, vertexColors: true });
    const ground = new Mesh(geometry, material);
    ground.receiveShadow = true;
    this.scene.add(ground);
  }

  private makeSky() {
    const geometry = this.owner.own(new SphereGeometry(142, 32, 32));
    const positions = geometry.getAttribute('position');
    const colors: number[] = [];
    const horizon = new Color(night);
    const zenith = new Color('#0b1327');
    const color = new Color();
    for (let i = 0; i < positions.count; i++) {
      const height = positions.getY(i) / 142;
      color.copy(horizon).lerp(zenith, MathUtils.smoothstep(height, -0.07, 0.63));
      colors.push(color.r, color.g, color.b);
    }
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    this.scene.add(new Mesh(geometry, new MaterialLibrary(this.owner).basic({
      vertexColors: true, side: BackSide, fog: false, toneMapped: false,
    })));
  }
}
