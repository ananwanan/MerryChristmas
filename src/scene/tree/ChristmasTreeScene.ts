import {
  Color, FogExp2, MathUtils, Raycaster, Scene, Vector2, Vector3, type PerspectiveCamera,
} from 'three';
import type { sampleStory } from '../../cinematic/ChristmasNight';
import { ParticleSystem, type ParticleLens } from '../../particles/ParticleSystem';
import type { CameraProfile } from '../../camera/CameraManager';
import { Lighting } from '../../renderer/lighting/Lighting';
import { lightingPresets } from '../../renderer/lighting/LightingPreset';
import { MaterialLibrary } from '../../renderer/materials/MaterialLibrary';
import type { Renderer } from '../../renderer/Renderer';
import { ResourceManager } from '../../resources/ResourceManager';
import { qualityPresets } from '../../settings/QualityPreset';
import type { Settings } from '../../settings/SettingsManager';
import type { DiagnosticRow, SceneEvents, SceneModule } from '../SceneManager';
import { CocoCharacter } from '../../characters/coco/CocoCharacter';
import { DecorationSystem } from '../decorations/DecorationSystem';
import { TreeBackdrop } from '../environment/TreeBackdrop';
import { WinterEnvironment } from '../environment/WinterEnvironment';
import { winterMoonDirection } from '../environment/WinterSky';
import type { EnvironmentConfig } from '../environment/EnvironmentConfig';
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
  readonly scene = new Scene();
  private readonly owner = new ResourceManager();
  readonly particles = this.owner.own(new ParticleSystem(this.scene));
  readonly lighting: Lighting;
  private readonly surfaces: MaterialLibrary;
  readonly environment?: WinterEnvironment;
  readonly coco?: CocoCharacter;
  private readonly selectionRay = new Raycaster();
  private readonly selectionPoint = new Vector2();
  private decoration?: DecorationSystem;
  private decorationsLost = false;
  private backdrop?: TreeBackdrop;
  private settings?: Readonly<Settings>;
  private view?: CameraProfile;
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

  constructor(renderer: Renderer, private readonly events: SceneEvents, readonly id: 'tree' | 'winter' = 'tree') {
    this.lighting = this.owner.own(new Lighting(renderer, this.scene));
    const anisotropy = renderer.three.capabilities.getMaxAnisotropy();
    this.surfaces = new MaterialLibrary(this.owner, anisotropy);
    if (id === 'winter') {
      this.environment = this.owner.own(new WinterEnvironment(this.scene, anisotropy));
      this.coco = this.owner.own(new CocoCharacter(this.scene, this.environment, () => this.events.changed(this, false)));
      this.config = treeConfig({ snowCoverage: 0.41 });
    }
  }

  pick(x: number, y: number, camera: PerspectiveCamera) {
    if (!this.environment) return;
    const objects = [...this.environment.pickables()].filter(o => o.userData.coco || o.userData.giftId);
    this.selectionRay.setFromCamera(this.selectionPoint.set(x,y),camera);
    let hit: import('three').Object3D | null | undefined = this.selectionRay.intersectObjects(objects,true)[0]?.object;
    while (hit && !hit.userData.coco && !hit.userData.giftId) hit = hit.parent;
    return hit?.userData.coco ? 'coco' : hit?.userData.giftId as string | undefined;
  }

  get decorations() { return this.decoration; }
  get bounds() { return this.tree?.model.bounds; }
  get cameraProfile() { return this.view ?? this.profile; }
  get model() { return this.tree?.model; }
  get statistics() { return this.tree?.statistics; }
  get ready() { return this.tree !== undefined; }
  get continuous() { return this.coco?.continuous === true || this.decoration?.continuous === true || this.particles.continuous || this.environment?.continuous === true; }

  initialize(settings?: Readonly<Settings>) {
    this.scene.background = new Color(night);
    this.scene.fog = new FogExp2(night, 0.049);
    this.materials = createTreeMaterials(this.surfaces);
    this.lighting.useFoliage(this.materials.foliage);
    this.backdrop = new TreeBackdrop(this.owner, this.surfaces, this.scene);
    this.backdrop.configure(true, 'Winter Night');
    if (settings) this.environment?.initialize(settings);
  }

  configure(settings: Readonly<Settings>) {
    const upcoming = this.queued?.config ?? this.building?.config ?? this.config;
    if ((!this.tree && !this.building) || settings.quality !== upcoming.quality) {
      void this.regenerate({ quality: settings.quality });
    }
    const reset = this.settings?.environmentEnabled !== settings.environmentEnabled;
    const cocoChanged = this.settings?.cocoEnabled !== settings.cocoEnabled;
    const changed = this.environment?.configure(settings);
    this.settings = settings;
    this.lighting.configure(settings, qualityPresets[settings.quality]);
    this.surfaces.setView(settings.renderView);
    this.configureAtmosphere(settings);
    const decorChanged = this.refreshDecorations();
    this.coco?.configure(settings, this.decoration);
    if (changed || decorChanged || cocoChanged) this.refreshEnvironmentCamera(reset);
  }

  configureEnvironment(patch: Partial<EnvironmentConfig> = {}, force = false) {
    if (!this.environment) throw new Error('Select the winter environment first');
    const changed = this.environment.regenerate(patch, force);
    if (!this.settings) return;
    this.configureAtmosphere(this.settings);
    const decorChanged = this.refreshDecorations();
    this.coco?.configure(this.settings, this.decoration);
    if (changed || decorChanged) this.refreshEnvironmentCamera(false);
  }

  private refreshDecorations() {
    if (!this.tree || !this.settings || this.id !== 'winter' || this.decorationsLost) return false;
    const current = this.decoration;
    if (!this.settings.decorationsEnabled && !current) return false;
    if (current?.matches(this.tree.model, this.settings)) {
      const changed = current.groundGroup.visible !== (this.settings.decorationsEnabled && this.settings.environmentEnabled);
      const shadows = current.castsGiftShadows;
      current.configure(this.settings);
      if (current.castsGiftShadows !== shadows) this.lighting.invalidateShadows();
      return changed;
    }
    this.attachDecorations(this.tree, new DecorationSystem(this.tree.model, this.environment, this.settings, current));
    return true;
  }

  private attachDecorations(tree: ChristmasTree, next: DecorationSystem) {
    const previous = this.decoration;
    tree.group.add(next.treeGroup);
    this.scene.add(next.groundGroup);
    this.decoration = next;
    previous?.dispose();
    if (next.castsGiftShadows || previous?.castsGiftShadows) this.lighting.invalidateShadows();
  }

  private sceneCamera(profile: CameraProfile) {
    const base = this.environment?.camera(profile) ?? profile;
    const decorated = this.decoration?.camera(base) ?? base;
    return this.coco?.camera(decorated) ?? decorated;
  }

  private configureAtmosphere(settings: Readonly<Settings>) {
    const active = this.environment?.enabled === true;
    this.lighting.setMoonDirection(active ? winterMoonDirection(settings.lightingPreset) : undefined);
    this.lighting.practical.position.set(active ? 2.8 : 3.3, active ? 1.67 : 2.7, active ? 2.4 : 3.25);
    this.filmPractical.copy(this.lighting.practical.position);
    this.backdrop?.configure(!active, settings.lightingPreset);
    const fog = this.scene.fog as FogExp2;
    fog.density = 0.049;
    this.environment?.atmosphere(fog);
    this.filmFog = fog.density;
    this.particles.configure(settings, fog, this.environment?.snow);
  }

  private refreshEnvironmentCamera(reset: boolean) {
    if (!this.profile) return;
    this.view = this.sceneCamera(this.profile);
    this.events.changed(this, reset);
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
    let nextDecor: DecorationSystem | undefined;
    try {
      next.configureDebug(this.debug);
      const profile = refit ? createTreeCamera(next) : this.profile;
      // Preserve the current scene if any part of the replacement fails to build.
      if (!this.decorationsLost && this.id === 'winter' && this.settings && (this.settings.decorationsEnabled || this.decoration)) {
        nextDecor = new DecorationSystem(next.model, this.environment, this.settings, this.decoration);
      }
      this.particles.replaceTree(next.model);
      if (nextDecor) this.attachDecorations(next, nextDecor);
      this.scene.add(next.group);
      this.tree = next;
      this.profile = profile;
      if (this.settings) this.coco?.configure(this.settings, this.decoration);
      this.view = profile && this.sceneCamera(profile);
      this.config = config;
    } catch (error) {
      nextDecor?.dispose();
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

  private film?: ReturnType<typeof sampleStory>;
  private filmComplete = false;
  private filmGift = 0;
  private filmFog = 0;
  private readonly filmPractical = new Vector3();

  setFilm(frame?: ReturnType<typeof sampleStory>, exploreTime = 0, complete = false) {
    if (this.film && !frame) {
      this.coco?.setDirectorMode(false);
      this.coco?.seek(exploreTime);
      this.lighting.sampleFilm();
      this.lighting.practical.position.copy(this.filmPractical);
      (this.scene.fog as FogExp2).density = this.filmFog;
    }
    if (frame) {
      const fog = this.scene.fog as FogExp2;
      fog.density = this.filmFog * frame.fog;
      const gift = this.settings?.giftsEnabled && this.settings.decorationsEnabled && this.environment?.enabled
        ? this.decoration?.heroGift : undefined;
      this.lighting.practical.position.copy(this.filmPractical);
      if (gift) {
        this.lighting.practical.position.lerp(gift.position, frame.sparkles * .42);
        this.lighting.practical.position.y += .18 * frame.sparkles;
      }
      this.lighting.sampleFilm(frame.warmth, frame.moon, gift ? frame.sparkles * 1.55 : 0);
    }
    if (this.filmGift !== (frame?.gift ?? 0)) this.lighting.invalidateShadows();
    this.filmGift = frame?.gift ?? 0;
    this.film = frame;
    this.filmComplete = complete;
  }

  update(_delta: number, elapsed: number, camera?: PerspectiveCamera, lens?: ParticleLens) {
    this.decoration?.update(elapsed, camera, this.film);
    this.particles.update(elapsed, lens, this.film);
    if (this.film) {
      const rest = MathUtils.smoothstep(elapsed, 61, 66) * (1 - .24 * this.film.sparkles);
      this.coco?.sampleFilm(elapsed, rest,
        MathUtils.smoothstep(elapsed, 53, 55) * (1 - MathUtils.smoothstep(elapsed, 55, 57)),
        this.decoration?.heroGift?.position, camera);
      if (this.filmComplete) this.coco?.setDirectorMode(false);
    } else this.coco?.update(elapsed, camera, this.particles.ribbon);
    this.environment?.update(elapsed, this.particles.wind, this.scene.fog as FogExp2, camera, lens, this.film);
    if (camera && this.tree?.update(camera, !!this.film)) this.lighting.invalidateShadows();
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
      ...this.decorationDiagnostics(),
      ...(this.coco ? this.cocoDiagnostics() : []),
      ...(this.environment?.diagnostics() ?? []),
    ];
  }

  private cocoDiagnostics(): DiagnosticRow[] {
    const stats = this.coco!.statistics;
    return [
      ['Coco · asset / behavior', stats.source + ' / ' + stats.state],
      ['Coco · quality / bones / fur cards', [stats.lod,stats.bones,stats.cards].join(' / ')],
      ['Coco · animation CPU / pickables', stats.animationMs.toFixed(2) + ' ms / ' + stats.pickables],
    ];
  }

  private decorationDiagnostics(): DiagnosticRow[] {
    const stats = this.decoration?.statistics;
    if (!stats) return [];
    return [
      ['Decorations · seed / signature', stats.seed + ' / ' + stats.signature],
      ['Theme / quality', stats.theme + ' / ' + stats.quality],
      ['Ornaments · active / valid / rejected / collisions', [stats.ornaments, stats.valid, stats.rejected, stats.collisions].join(' / ')],
      ['Bulbs / practicals / gifts / pickables', [stats.bulbs, stats.practicals, stats.gifts, stats.pickables].join(' / ')],
      ['Decoration meshes / triangles', stats.draws + ' / ' + stats.triangles],
      ['Decoration build / animation', stats.buildMs.toFixed(1) + ' ms / ' + stats.animation],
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
    this.environment?.restore();
    this.decorationsLost = false;
    const previous = this.decoration;
    if (previous && this.tree && this.settings) {
      this.attachDecorations(this.tree, new DecorationSystem(this.tree.model, this.environment, this.settings, previous));
    }
    if (this.settings) this.configureAtmosphere(this.settings);
    this.particles.restore();
    if (this.settings) this.coco?.configure(this.settings, this.decoration);
    this.coco?.restore();
    this.lighting.invalidateShadows();
  }

  releaseGraphics() {
    this.decorationsLost = true;
    this.decoration?.dispose();
    this.coco?.releaseGraphics();
    this.tree?.releaseGraphics();
    this.particles.releaseGraphics();
    this.environment?.releaseGraphics();
    this.lighting.releaseGraphics();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.worker?.terminate();
    this.worker = undefined;
    this.pending?.reject(new DOMException('Tree scene disposed', 'AbortError'));
    this.pending = this.building = this.queued = undefined;
    this.decoration?.dispose();
    this.decoration = undefined;
    this.tree?.dispose();
    this.tree = undefined;
    this.scene.clear();
    this.owner.dispose();
  }
}
