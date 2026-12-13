import { CameraManager } from '../camera/CameraManager';
import { CinematicDirector } from '../cinematic/CinematicDirector';
import { Renderer } from '../renderer/Renderer';
import { RenderPipeline } from '../renderer/RenderPipeline';
import { RenderStatistics } from '../renderer/RenderStatistics';
import { ResourceManager } from '../resources/ResourceManager';
import { SceneManager, type SceneEvents, type SceneFactories } from '../scene/SceneManager';
import { qualityPresets } from '../settings/QualityPreset';
import type { Settings } from '../settings/SettingsManager';
import { FrameLoop } from './FrameLoop';
import { AudioEngine } from '../audio/AudioEngine';
import { ChristmasTreeScene } from '../scene/tree/ChristmasTreeScene';

export class Engine {
  private readonly owner = new ResourceManager();
  readonly renderer: Renderer;
  readonly camera: CameraManager;
  readonly scenes: SceneManager;
  readonly pipeline: RenderPipeline;
  readonly statistics: RenderStatistics;
  readonly loop: FrameLoop;
  readonly film = new CinematicDirector();
  readonly audio: AudioEngine;
  private contextLost = false;
  private contextGeneration = 0;
  private disposed = false;
  private width = 0;
  private height = 0;
  private dpr = 0;
  private needsDraw = true;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private settings: Readonly<Settings>,
    private readonly status: (message: string, failed?: boolean) => void,
    private readonly report: () => void,
    factories: SceneFactories,
    initialScene: string,
    private readonly renderContinuously = false,
  ) {
    const owner = this.owner;
    try {
      this.renderer = owner.own(new Renderer(canvas));
      this.camera = owner.own(new CameraManager(canvas));
      const moved = () => { this.needsDraw = true; };
      this.camera.controls.addEventListener('change', moved);
      owner.defer(() => this.camera.controls.removeEventListener('change', moved));
      this.scenes = owner.own(new SceneManager());
      this.pipeline = owner.own(new RenderPipeline(this.renderer));
      this.statistics = owner.own(new RenderStatistics(this.renderer));
      this.audio = owner.own(new AudioEngine(this.film.timeline, settings, this.renderContinuously, this.filmGiftPosition));
      this.loop = owner.own(new FrameLoop((time) => {
        if (window.devicePixelRatio !== this.dpr) this.resize();
        this.draw(time.deltaTime, time.elapsedTime, this.loop.time.paused, time.unscaledDelta);
      }));
      const events: SceneEvents = {
        changed: (scene, refitCamera) => {
          if (this.scenes.current !== scene || this.disposed || this.contextLost) return;
          this.refreshSceneCamera(!refitCamera);
          this.status('');
        },
        failed: (scene, error) => {
          if (this.scenes.current !== scene || this.disposed || this.contextLost) return;
          this.status('The scene could not finish building. Restart the renderer to try again.', true);
          console.warn('Scene generation failed', error);
        },
      };
      for (const [id, create] of Object.entries(factories)) this.scenes.register(id, () => create(this.renderer, events));
      this.switchScene(initialScene);
      canvas.addEventListener('webglcontextlost', this.onLost);
      canvas.addEventListener('webglcontextrestored', this.onRestored);
      owner.defer(() => {
        canvas.removeEventListener('webglcontextlost', this.onLost);
        canvas.removeEventListener('webglcontextrestored', this.onRestored);
      });
      const observer = new ResizeObserver(() => this.resize());
      const windowResized = () => this.resize();
      window.addEventListener('resize', windowResized);
      owner.defer(() => window.removeEventListener('resize', windowResized));
      owner.defer(() => observer.disconnect());
      observer.observe(canvas);
    } catch (error) {
      owner.dispose();
      throw error;
    }
  }

  start() { this.loop.start(); this.syncAudioClock(); }
  stop() { this.loop.stop(); this.syncAudioClock(); }
  pause(reason?: string) { this.loop.pause(reason); this.syncAudioClock(); this.statistics.resetTiming(); }
  resume(reason?: string) { this.loop.resume(reason); this.syncAudioClock(); }
  step() { if (!this.contextLost) this.loop.step(); }

  private syncAudioClock() { this.audio.setActive(!this.loop.time.paused); }

  configureAudio(settings: Readonly<Settings>) {
    this.settings = settings;
    this.audio.configure(settings);
  }

  configure(settings: Readonly<Settings>) {
    this.configureAudio(settings);
    if (this.contextLost || this.disposed || this.renderer.gl.isContextLost()) return;
    const active = this.scenes.current;
    if (!active) return;
    active.configure?.(settings);
    this.configurePipeline();
  }

  private configurePipeline() {
    const settings = this.settings;
    const preset = qualityPresets[settings.quality];
    this.resize(false);
    this.pipeline.configure(settings, preset);
    if (this.loop.time.paused) this.drawCurrent();
  }

  reloadScene() {
    const id = this.scenes.current?.id;
    if (id) this.switchScene(id, true);
  }

  switchScene(id: string, preserveCamera = false) {
    if (this.contextLost || this.disposed || this.renderer.gl.isContextLost()) return;
    this.film.exit(this.camera, this.loop.time.elapsedTime);
    this.audio.resetScene();
    // Submit the old scene before initialization starts compiling and releasing scene-local programs.
    if (this.scenes.current) this.renderer.gl.flush();
    this.scenes.load(id, this.settings);
    const current = this.scenes.current!;
    if (current.ready === false) delete this.canvas.dataset.rendered;
    this.camera.setProfile(current.cameraProfile, preserveCamera);
    this.pipeline.resetFocus();
    this.configurePipeline();
  }

  setCameraPreset(name: string) {
    this.film.exit(this.camera, this.loop.time.elapsedTime);
    this.camera.selectPreset(name);
    if (this.loop.time.paused) this.drawCurrent();
  }

  refreshSceneCamera(preservePose: boolean) {
    this.camera.setProfile(this.scenes.current?.cameraProfile, preservePose);
    this.needsDraw = true;
    if (this.loop.time.paused) this.drawCurrent();
  }

  resetCamera() {
    this.film.exit(this.camera, this.loop.time.elapsedTime);
    this.camera.reset();
    if (this.loop.time.paused) this.drawCurrent();
  }

  capture(seconds: number) {
    this.pause('capture');
    this.loop.time.seek(seconds);
    this.drawCurrent();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    delete this.canvas.dataset.rendered;
    this.owner.dispose();
  }

  // Keep resize, draw and readback in one task, before the compositor clears WebGL.
  photograph(width: number, height: number) {
    const { renderer, camera, pipeline } = this;
    const { gl } = renderer;
    const preset = qualityPresets[this.settings.quality];
    const viewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
    const limit = Math.min(renderer.capabilities.maxTextureSize, renderer.capabilities.maxRenderbufferSize);
    if (!viewport || this.contextLost || this.disposed || !this.canvas.dataset.rendered ||
        this.scenes.current?.ready === false || width < 1 || height < 1 ||
        width * height > 3840 * 2160 || width > Math.min(limit, viewport[0]) || height > Math.min(limit, viewport[1])) {
      throw new Error('Unsupported capture size or graphics unavailable');
    }
    const image = document.createElement('canvas');
    image.width = width;
    image.height = height;
    const ctx = image.getContext('2d');
    if (!ctx) throw new Error('No image buffer');
    const aspect = camera.camera.aspect;
    const hdr = pipeline.hdr;
    try {
      renderer.resize(width, height, preset, true);
      if (gl.drawingBufferWidth !== width || gl.drawingBufferHeight !== height) throw new Error('Buffer allocation failed');
      camera.camera.aspect = width / height;
      camera.camera.updateProjectionMatrix();
      pipeline.resize(preset);
      this.draw(0, this.loop.time.elapsedTime, true, 0, true);
      if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR || pipeline.hdr !== hdr) throw new Error('Rendering failed');
      ctx.drawImage(this.canvas, 0, 0);
      return ctx;
    } catch (error) {
      image.width = 0;
      throw error;
    } finally {
      camera.camera.aspect = aspect;
      camera.camera.updateProjectionMatrix();
      if (!gl.isContextLost()) {
        this.resize(false);
        if (hdr && !pipeline.hdr) pipeline.dispose();
        pipeline.configure(this.settings, preset);
        this.draw(0, this.loop.time.elapsedTime, true, 0, true);
      }
    }
  }

  private resize(redraw = true) {
    if (this.disposed || this.contextLost || this.renderer.gl.isContextLost()) return;
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (!width || !height) return;
    const preset = qualityPresets[this.settings.quality];
    this.renderer.resize(width, height, preset);
    if (this.width !== width || this.height !== height) this.camera.resize(width, height);
    this.width = width;
    this.height = height;
    this.dpr = window.devicePixelRatio;
    this.needsDraw = true;
    if (!redraw) return;
    this.pipeline.resize(preset);
    if (this.loop.time.paused) this.drawCurrent();
  }

  requestRender() {
    this.needsDraw = true;
    this.updateAudio();
    if (this.loop.time.paused || this.loop.time.timeScale === 0) this.drawCurrent();
  }

  private drawCurrent() { this.draw(0, this.loop.time.elapsedTime, true); }

  private readonly filmGiftPosition = () => {
    const scene = this.scenes.current;
    if (scene instanceof ChristmasTreeScene && this.settings.decorationsEnabled && this.settings.giftsEnabled && scene.environment?.enabled) {
      return scene.decorations?.heroGift?.position;
    }
  };

  private updateAudio() {
    if (!this.audio.running) return;
    const scene = this.scenes.current;
    const winter = scene instanceof ChristmasTreeScene && scene.id === 'winter' && scene.ready !== false;
    const coco = winter ? scene.coco : undefined;
    this.audio.update(this.camera.camera, winter, this.film.active, this.settings.windStrength,
      winter && this.settings.forestEnabled && !!scene.environment?.enabled,
      winter ? scene.environment?.hearthPosition : undefined, coco?.audioPosition, coco?.sleeping);
  }

  private draw(delta: number, elapsed: number, force: boolean, filmDelta = 0, still = false) {
    const current = this.scenes.current;
    if (this.contextLost || this.disposed || !this.width || !this.height || current?.ready === false || this.renderer.gl.isContextLost()) return;
    if (this.film.active && this.film.timeline.state !== 'playing' && !force && !this.needsDraw) {
      this.updateAudio();
      return;
    }
    const now = performance.now();
    const film = this.film.sample(this.camera, filmDelta);
    this.renderer.three.toneMappingExposure = this.settings.exposure * (film?.exposure ?? 1);
    if (!still) this.camera.update(delta);
    const focusing = this.pipeline.updateFocus(this.camera.focusDistance, film ? 0 : delta, !!film);
    const animated = current?.continuous !== false && this.loop.time.timeScale > 0;
    if (!force && !film && !this.renderContinuously && !animated && !this.needsDraw && !focusing) return;
    this.needsDraw = false;
    this.statistics.begin(now);
    try {
      this.scenes.update(delta, film ? this.film.timeline.time : elapsed, this.camera.camera, this.pipeline.particleLens(this.camera.focusScale));
      this.updateAudio();
      if (current) this.pipeline.render(current.scene, this.camera.camera, this.camera.focusScale, this.renderer.pixelRatio, film?.bloom);
      if (!this.canvas.dataset.rendered) this.canvas.dataset.rendered = 'true';
    } finally { this.statistics.end(now); }
    this.report();
  }

  private readonly onLost = (event: Event) => {
    event.preventDefault();
    this.contextLost = true;
    this.contextGeneration++;
    this.pause('context');
    delete this.canvas.dataset.rendered;
    this.statistics.contextLost();
    this.pipeline.dispose();
    this.scenes.releaseGraphics();
    this.renderer.releaseGraphics();
    this.status('Graphics connection lost. Waiting for WebGL 2 to recover.');
  };

  private readonly onRestored = () => {
    try {
      // The Three renderer's listener runs first and recreates its internal GL state.
      this.renderer.restore();
      this.statistics.restore();
      this.scenes.restore();
      const generation = this.contextGeneration;
      const assets = this.film.assetsReady;
      if (assets) {
        // Hold the playhead until the character can be sampled again.
        void assets.then(() => {
          if (!this.disposed && generation === this.contextGeneration) this.finishRestore();
        }).catch(this.failRestore);
      } else this.finishRestore();
    } catch (error) {
      this.failRestore(error);
    }
  };

  private finishRestore() {
    this.contextLost = false;
    this.camera.setProfile(this.scenes.current?.cameraProfile, true);
    this.configure(this.settings);
    this.status('');
    this.resume('context');
  }

  private readonly failRestore = (error: unknown) => {
    if (this.disposed) return;
    this.contextLost = true;
    this.status('Graphics recovery failed. Restart the renderer to try again.', true);
    console.warn('Graphics recovery failed', error);
  };
}
