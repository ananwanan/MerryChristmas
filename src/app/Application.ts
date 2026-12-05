import { Engine } from '../core/Engine';
import { lightingPresets } from '../renderer/lighting/LightingPreset';
import { environmentCameraPresets } from '../scene/environment/EnvironmentCamera';
import type { EnvironmentConfig } from '../scene/environment/EnvironmentConfig';
import type { SceneFactories } from '../scene/SceneManager';
import { ChristmasTreeScene } from '../scene/tree/ChristmasTreeScene';
import { treeCameraPresets } from '../scene/tree/TreeCamera';
import type { CrownStyle, TreeConfig } from '../scene/tree/TreeConfig';
import type { TreeDebugOptions, TreeOverlay } from '../scene/tree/TreeDebug';
import { ChristmasLab } from '../scene/validation/ChristmasLab';
import { SettingsManager, type Settings } from '../settings/SettingsManager';
import { DebugPanel } from '../ui/DebugPanel';

const instances = new WeakMap<HTMLElement, Application>();
const scenes = {
  lab: (renderer) => new ChristmasLab(renderer),
  tree: (renderer, events) => new ChristmasTreeScene(renderer, events),
  winter: (renderer, events) => new ChristmasTreeScene(renderer, events, 'winter'),
} satisfies SceneFactories;
type SceneId = keyof typeof scenes;

export class Application {
  private engine?: Engine;
  private readonly listeners = new AbortController();
  private readonly motion = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly settings: SettingsManager;
  private readonly debug: DebugPanel;
  private readonly form: HTMLFormElement;
  private readonly panel: HTMLElement;
  private readonly message: HTMLElement;
  private readonly retry: HTMLButtonElement;
  private readonly treeCamera: HTMLSelectElement;
  private readonly treeForm: HTMLFormElement;
  private readonly treeDebug: HTMLFormElement;
  private readonly params = new URLSearchParams(location.search);
  private readonly captureMode = this.params.has('capture');
  private sceneId: SceneId;

  static mount(root: HTMLElement) {
    const existing = instances.get(root);
    if (existing) return existing;
    const app = new Application(root);
    instances.set(root, app);
    return app;
  }

  private constructor(private readonly root: HTMLElement) {
    const requested = this.params.get('scene');
    this.sceneId = requested === 'lab' || requested === 'tree' || requested === 'winter' ? requested : this.captureMode ? 'lab' : 'winter';
    this.settings = new SettingsManager(!this.captureMode);
    const captureQuality = this.params.get('quality');
    if (this.captureMode && captureQuality) this.settings.update({ quality: captureQuality as Settings['quality'] });
    this.form = root.querySelector('form')!;
    this.form.querySelector('select[name="lightingPreset"]')!.replaceChildren(
      ...Object.keys(lightingPresets).map((preset) => new Option(preset)),
    );
    this.panel = root.querySelector('#lab-panel')!;
    this.message = root.querySelector('#render-status')!;
    this.retry = root.querySelector('#retry')!;
    this.treeCamera = root.querySelector('#tree-camera')!;
    this.treeForm = root.querySelector('#tree-options')!;
    this.treeDebug = root.querySelector('#tree-debug')!;
    this.debug = new DebugPanel(root.querySelector('#statistics')!);
    const options = { signal: this.listeners.signal };
    root.querySelector('#reset-camera')!.addEventListener('click', () => {
      this.engine?.resetCamera();
      this.syncTreeControls();
    }, options);
    root.querySelector('#reset-settings')!.addEventListener('click', () => {
      this.settings.reset();
      this.apply();
    }, options);
    this.retry.addEventListener('click', () => this.initialize(true), options);
    const seed = this.form.querySelector<HTMLInputElement>('[name="environmentSeed"]')!;
    const setEnvironmentSeed = () => {
      this.settings.update({ environmentSeed: seed.valueAsNumber });
      this.apply();
    };
    seed.addEventListener('change', setEnvironmentSeed, options);
    root.querySelector('#regenerate-environment')!.addEventListener('click', () => {
      setEnvironmentSeed();
      this.treeScene.configureEnvironment({}, true);
      this.engine?.configure(this.settings.current);
    }, options);
    this.form.addEventListener('input', (event) => {
      const input = event.target as HTMLInputElement | HTMLSelectElement;
      if (input === seed) return;
      const value = input instanceof HTMLSelectElement ? input.value : input.type === 'checkbox' ? input.checked : input.valueAsNumber;
      const patch = { [input.name]: value };
      this.settings.update(patch);
      this.apply();
    }, options);
    this.treeCamera.addEventListener('change', () => {
      if (this.engine?.scenes.current?.cameraProfile) this.engine.setCameraPreset(this.treeCamera.value);
    }, options);
    this.treeForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const data = new FormData(this.treeForm);
      void this.regenerateTree({
        seed: Number(data.get('seed')), crownProfile: data.get('profile') as CrownStyle, snowCoverage: Number(data.get('snow')),
      }, true).catch(() => {});
    }, options);
    this.treeDebug.addEventListener('change', () => {
      const data = new FormData(this.treeDebug);
      this.setTreeDebug({
        overlay: data.get('overlay') as TreeOverlay, wood: data.has('wood'), needles: data.has('needles'), snow: data.has('snow'),
      });
    }, options);
    document.addEventListener('visibilitychange', () => this.visibility(), options);
    window.addEventListener('pagehide', (event) => {
      if (event.persisted) this.engine?.pause('pagehide');
      else this.dispose();
    }, options);
    window.addEventListener('pageshow', () => {
      this.visibility();
      this.engine?.resume('pagehide');
    }, options);
    this.motion.addEventListener('change', () => this.updateMotion(), options);
    this.initialize();
  }

  dispose() {
    this.listeners.abort();
    this.engine?.dispose();
    this.engine = undefined;
    instances.delete(this.root);
    if (this.captureMode) delete window.renderLab;
  }

  private initialize(replace = false) {
    this.engine?.dispose();
    this.engine = undefined;
    let canvas = this.root.querySelector('canvas')!;
    if (replace) {
      const replacement = canvas.cloneNode() as HTMLCanvasElement;
      canvas.replaceWith(replacement);
      canvas = replacement;
    }
    canvas.hidden = false;
    this.showStatus('');
    try {
      const engine = new Engine(canvas, this.settings.current, (message, failed) => {
        this.showStatus(message, failed);
      }, () => this.refreshDebug(), scenes, this.sceneId, this.captureMode);
      this.engine = engine;
      this.updateSceneUI();
      if (this.sceneId !== 'lab') void this.treeScene.settled().then(() => this.syncTreeControls(), () => {});
      this.visibility();
      engine.start();
      this.updateMotion();
      this.apply();
      if (this.captureMode) {
        window.renderLab = {
          engine,
          settings: (patch) => { this.settings.update(patch); this.apply(); },
          capture: (seconds = 0) => engine.capture(seconds),
          remount: () => { this.dispose(); return Application.mount(this.root); },
          switchScene: async (id) => {
            engine.switchScene(id);
            this.sceneId = id;
            this.updateSceneUI();
            if (id !== 'lab') await this.treeScene.settled();
            this.syncTreeControls();
          },
          camera: (preset) => { engine.setCameraPreset(preset); this.syncTreeControls(); },
          treeOptions: (patch, force) => this.regenerateTree(patch, force),
          treeDebug: (patch) => this.setTreeDebug(patch),
          environmentOptions: (patch, force) => {
            this.treeScene.configureEnvironment(patch, force);
            engine.configure(this.settings.current);
          },
          ready: () => this.sceneId !== 'lab' ? this.treeScene.settled() : Promise.resolve(),
        };
        engine.capture(0);
      }
    } catch (error) {
      this.engine?.dispose();
      this.engine = undefined;
      canvas.hidden = true;
      this.showStatus('The 3D scene could not start. Try a browser with WebGL 2 enabled.', true);
      console.warn('3D scene initialization failed', error);
    }
  }

  private showStatus(message: string, failed = false) {
    this.message.textContent = message;
    this.message.hidden = !message;
    this.retry.hidden = !failed;
  }

  private visibility() {
    if (document.hidden) this.engine?.pause('visibility');
    else this.engine?.resume('visibility');
  }

  private updateMotion() {
    const engine = this.engine;
    if (!engine) return;
    // Keep the loop available for interactive orbit controls while freezing scene time.
    const reduced = this.motion.matches && !this.captureMode;
    engine.loop.time.timeScale = reduced ? 0 : 1;
  }

  private apply() {
    const settings = this.settings.current;
    this.engine?.configure(settings);
    for (const input of this.form.querySelectorAll('input, select')) {
      const control = input as HTMLInputElement | HTMLSelectElement;
      const value = settings[control.name as keyof Settings];
      if (control instanceof HTMLInputElement && control.type === 'checkbox') control.checked = Boolean(value);
      else control.value = String(value);
    }
    this.panel.querySelector('dl')!.hidden = !settings.debug;
    this.form.querySelector<HTMLElement>('[data-particle-debug]')!.hidden = !settings.debug;
    this.treeDebug.hidden = this.sceneId === 'lab' || !settings.debug;
    this.form.querySelector<HTMLElement>('[data-environment-settings]')!.hidden = this.sceneId !== 'winter' || !settings.debug;
    this.syncCameraOptions();
    this.refreshDebug(true);
  }

  private get treeScene() {
    const scene = this.engine?.scenes.current;
    if (!(scene instanceof ChristmasTreeScene)) throw new Error('Select the procedural tree scene first');
    return scene;
  }

  private async regenerateTree(patch: Partial<Omit<TreeConfig, 'quality'>>, force = false) {
    if (!this.engine) return;
    await this.treeScene.regenerate(patch, force);
    this.syncTreeControls();
  }

  private setTreeDebug(patch: Partial<TreeDebugOptions>) {
    const scene = this.treeScene;
    scene.setDebug(patch);
    this.engine?.configure(this.settings.current);
  }

  private updateSceneUI() {
    const tree = this.sceneId !== 'lab';
    this.root.dataset.scene = this.sceneId;
    for (const element of this.root.querySelectorAll<HTMLElement>('[data-lab]')) element.hidden = tree;
    for (const element of this.root.querySelectorAll<HTMLElement>('[data-tree]')) element.hidden = !tree;
    for (const element of this.root.querySelectorAll<HTMLElement>('[data-other-scene]')) {
      element.hidden = element.dataset.otherScene === this.sceneId;
    }
    this.treeDebug.hidden = !tree || !this.settings.current.debug;
    this.root.querySelector('canvas')!.setAttribute('aria-label', tree ? 'A procedural fir tree rendered in 3D' : 'Gold Christmas star and ornaments rendered in 3D');
    this.syncTreeControls();
  }

  private syncTreeControls() {
    const scene = this.engine?.scenes.current;
    if (!(scene instanceof ChristmasTreeScene) || !scene.model) return;
    const config = scene.model.config;
    this.syncCameraOptions();
    (this.treeForm.elements.namedItem('seed') as HTMLInputElement).valueAsNumber = config.seed;
    (this.treeForm.elements.namedItem('profile') as HTMLSelectElement).value = config.crownProfile;
    (this.treeForm.elements.namedItem('snow') as HTMLSelectElement).value = String(config.snowCoverage);
  }

  private syncCameraOptions() {
    const profile = this.engine?.scenes.current?.cameraProfile;
    const options = { ...environmentCameraPresets, ...treeCameraPresets };
    const names = this.sceneId === 'winter' && this.settings.current.environmentEnabled
      ? Object.keys(options) : Object.keys(treeCameraPresets);
    if (this.treeCamera.options.length !== names.length) {
      this.treeCamera.replaceChildren(...names.map(id => new Option(options[id as keyof typeof options], id)));
    }
    if (profile && this.engine) this.treeCamera.value = this.engine.camera.presetName;
  }

  private refreshDebug(force = false) {
    if (this.engine) this.debug.update(this.engine, this.settings.current, force);
  }
}

declare global {
  interface Window {
    renderLab?: {
      engine: Engine;
      settings(patch: Partial<Settings>): void;
      capture(seconds?: number): void;
      remount(): Application;
      switchScene(id: SceneId): Promise<void>;
      camera(preset: string): void;
      treeOptions(patch: Partial<Omit<TreeConfig, 'quality'>>, force?: boolean): Promise<void>;
      treeDebug(patch: Partial<TreeDebugOptions>): void;
      environmentOptions(patch?: Partial<EnvironmentConfig>, force?: boolean): void;
      ready(): Promise<void>;
    };
  }
}
