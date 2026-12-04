import { InstancedMesh, Line, Material, Mesh, Points, Texture, type Box3, type PerspectiveCamera, type Scene } from 'three';
import type { ParticleLens } from '../particles/ParticleSystem';
import type { CameraProfile } from '../camera/CameraManager';
import type { Renderer } from '../renderer/Renderer';
import type { Settings } from '../settings/SettingsManager';

export type DiagnosticRow = readonly [label: string, value: string];

export interface SceneModule {
  readonly id?: string;
  readonly scene: Scene;
  readonly bounds?: Box3;
  readonly cameraProfile?: CameraProfile;
  readonly ready?: boolean;
  readonly continuous?: boolean;
  initialize(settings?: Readonly<Settings>): void;
  configure?(settings: Readonly<Settings>): void;
  diagnostics?(): DiagnosticRow[];
  update(delta: number, elapsed: number, camera?: PerspectiveCamera, lens?: ParticleLens): void;
  releaseGraphics?(): void;
  restore(): void;
  dispose(): void;
}

export interface SceneEvents {
  changed(scene: SceneModule, refitCamera: boolean): void;
  failed(scene: SceneModule, error: unknown): void;
}

export type SceneFactories = Readonly<Record<string, (renderer: Renderer, events: SceneEvents) => SceneModule>>;

export class SceneManager {
  private active?: SceneModule;
  private readonly factories = new Map<string, () => SceneModule>();

  get current() { return this.active; }

  register(id: string, factory: () => SceneModule) {
    if (!id || this.factories.has(id)) throw new Error('Invalid or duplicate scene ID: ' + id);
    this.factories.set(id, factory);
  }

  load(id: string, settings: Readonly<Settings>) {
    const factory = this.factories.get(id);
    if (!factory) throw new Error('Unknown scene: ' + id);
    const next = factory();
    if (next.id !== id) {
      next.dispose();
      throw new Error('Scene ID does not match registration: ' + id);
    }
    this.switchTo(next, settings);
  }

  switchTo(next: SceneModule, settings?: Readonly<Settings>) {
    if (next === this.active) return;
    try {
      next.initialize(settings);
      if (settings) next.configure?.(settings);
    }
    catch (error) { next.dispose(); throw error; }
    const previous = this.active;
    this.active = next;
    previous?.dispose();
  }

  update(delta: number, elapsed: number, camera: PerspectiveCamera, lens: ParticleLens) {
    this.active?.update(delta, elapsed, camera, lens);
  }
  restore() { this.active?.restore(); }

  releaseGraphics() {
    const current = this.active;
    if (!current) return;
    current.releaseGraphics?.();
    // Release old renderer registrations while the old context is lost. The CPU-side
    // attributes and textures stay with the scene for Three's lazy upload on restore.
    const resources = new Set<{ dispose(): void }>();
    current.scene.traverse((object) => {
      if (!(object instanceof Mesh || object instanceof Line || object instanceof Points)) return;
      if (object instanceof InstancedMesh) resources.add(object);
      resources.add(object.geometry);
      for (const material of [object.material].flat()) {
        if (!(material instanceof Material)) continue;
        if (!resources.has(material)) {
          for (const value of Object.values(material)) if (value instanceof Texture) resources.add(value);
        }
        resources.add(material);
      }
    });
    for (const resource of resources) resource.dispose();
  }

  dispose() {
    const scene = this.active;
    this.active = undefined;
    scene?.dispose();
  }
}
