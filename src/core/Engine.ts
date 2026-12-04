import { CameraManager } from '../camera/CameraManager';
import { Renderer } from '../renderer/Renderer';
import { RenderPipeline } from '../renderer/RenderPipeline';
import { RenderStatistics } from '../renderer/RenderStatistics';
import { ResourceManager } from '../resources/ResourceManager';
import { SceneManager } from '../scene/SceneManager';
import { ChristmasLab } from '../scene/validation/ChristmasLab';
import { qualityPresets } from '../settings/QualityPreset';
import type { Settings } from '../settings/SettingsManager';
import { FrameLoop } from './FrameLoop';

export class Engine {
  private readonly owner = new ResourceManager();
  readonly renderer: Renderer;
  readonly camera: CameraManager;
  readonly scenes: SceneManager;
  readonly pipeline: RenderPipeline;
  readonly statistics: RenderStatistics;
  readonly loop: FrameLoop;
  private lab: ChristmasLab;
  private contextLost = false;
  private disposed = false;
  private width = 0;
  private height = 0;
  private dpr = 0;
  private captureTime?: number;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private settings: Readonly<Settings>,
    private readonly status: (message: string, failed?: boolean) => void,
    private readonly report: () => void,
  ) {
    const owner = this.owner;
    try {
      this.renderer = owner.own(new Renderer(canvas));
      this.camera = owner.own(new CameraManager(canvas));
      this.scenes = owner.own(new SceneManager());
      this.pipeline = owner.own(new RenderPipeline(this.renderer));
      this.statistics = owner.own(new RenderStatistics(this.renderer));
      this.loop = owner.own(new FrameLoop((time) => {
        if (window.devicePixelRatio !== this.dpr) this.resize();
        this.draw(time.deltaTime, time.elapsedTime);
      }));
      this.lab = new ChristmasLab(this.renderer);
      this.scenes.switchTo(this.lab);
      this.configure(settings);
      canvas.addEventListener('webglcontextlost', this.onLost);
      canvas.addEventListener('webglcontextrestored', this.onRestored);
      owner.defer(() => {
        canvas.removeEventListener('webglcontextlost', this.onLost);
        canvas.removeEventListener('webglcontextrestored', this.onRestored);
      });
      const observer = new ResizeObserver(() => this.resize());
      owner.defer(() => observer.disconnect());
      observer.observe(canvas);
    } catch (error) {
      owner.dispose();
      throw error;
    }
  }

  start() { this.loop.start(); }
  stop() { this.loop.stop(); }
  pause(reason?: string) { this.loop.pause(reason); this.statistics.resetTiming(); }
  resume(reason?: string) { this.loop.resume(reason); }
  step() { if (!this.contextLost) this.loop.step(); }

  configure(settings: Readonly<Settings>) {
    this.settings = settings;
    if (this.contextLost || this.disposed) return;
    const preset = qualityPresets[settings.quality];
    this.lab.lighting.configure(preset, settings.keyIntensity);
    this.resize(false);
    this.pipeline.configure(settings, preset, this.lab.scene, this.camera.camera);
    if (this.loop.time.paused) this.drawCurrent();
  }

  reloadScene() {
    if (this.contextLost || this.disposed) return;
    const next = new ChristmasLab(this.renderer);
    this.scenes.switchTo(next);
    this.lab = next;
    this.configure(this.settings);
  }

  resetCamera() {
    this.camera.reset();
    if (this.loop.time.paused) this.drawCurrent();
  }

  capture(seconds: number) {
    this.pause('capture');
    this.captureTime = seconds;
    this.drawCurrent();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    delete this.canvas.dataset.rendered;
    this.owner.dispose();
  }

  private resize(redraw = true) {
    if (this.disposed || this.contextLost) return;
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (!width || !height) return;
    const preset = qualityPresets[this.settings.quality];
    this.renderer.resize(width, height, preset);
    if (this.width !== width || this.height !== height) this.camera.resize(width, height);
    this.width = width;
    this.height = height;
    this.dpr = window.devicePixelRatio;
    if (!redraw) return;
    this.pipeline.resize(preset);
    if (this.loop.time.paused) this.drawCurrent();
  }

  private drawCurrent() { this.draw(0, this.captureTime ?? this.loop.time.elapsedTime); }

  private draw(delta: number, elapsed: number) {
    if (this.contextLost || this.disposed || !this.width || !this.height) return;
    const now = performance.now();
    this.statistics.begin(now);
    try {
      this.camera.update(delta);
      this.scenes.update(delta, elapsed);
      const scene = this.scenes.current?.scene;
      if (scene) this.pipeline.render(scene, this.camera.camera, delta);
      if (!this.canvas.dataset.rendered) this.canvas.dataset.rendered = 'true';
    } finally { this.statistics.end(now); }
    this.report();
  }

  private readonly onLost = (event: Event) => {
    event.preventDefault();
    this.contextLost = true;
    this.pause('context');
    delete this.canvas.dataset.rendered;
    this.status('Graphics connection lost. Waiting for WebGL 2 to recover.');
  };

  private readonly onRestored = () => {
    try {
      // The Three renderer's listener runs first and recreates its internal GL state.
      this.renderer.restore();
      this.statistics.restore();
      this.pipeline.dispose();
      this.scenes.restore();
      this.contextLost = false;
      this.configure(this.settings);
      this.status('');
      this.resume('context');
    } catch (error) {
      this.contextLost = true;
      this.status('Graphics recovery failed. Restart the renderer to try again.', true);
      console.warn('Graphics recovery failed', error);
    }
  };
}
