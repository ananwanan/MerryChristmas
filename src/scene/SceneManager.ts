import type { Box3, PerspectiveCamera, Scene } from 'three';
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
  initialize(settings?: Readonly<Settings>): void;
  configure?(settings: Readonly<Settings>): void;
  diagnostics?(): DiagnosticRow[];
  update(delta: number, elapsed: number, camera?: PerspectiveCamera): void;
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

  update(delta: number, elapsed: number, camera: PerspectiveCamera) { this.active?.update(delta, elapsed, camera); }
  restore() { this.active?.restore(); }

  dispose() {
    const scene = this.active;
    this.active = undefined;
    scene?.dispose();
  }
}
