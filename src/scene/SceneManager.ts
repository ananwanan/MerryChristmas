import type { Scene } from 'three';

export interface SceneModule {
  readonly scene: Scene;
  initialize(): void;
  update(delta: number, elapsed: number): void;
  restore(): void;
  dispose(): void;
}

export class SceneManager {
  private active?: SceneModule;

  get current() { return this.active; }

  switchTo(next: SceneModule) {
    if (next === this.active) return;
    try { next.initialize(); }
    catch (error) { next.dispose(); throw error; }
    const previous = this.active;
    this.active = next;
    previous?.dispose();
  }

  update(delta: number, elapsed: number) { this.active?.update(delta, elapsed); }
  restore() { this.active?.restore(); }

  dispose() {
    const scene = this.active;
    this.active = undefined;
    scene?.dispose();
  }
}
