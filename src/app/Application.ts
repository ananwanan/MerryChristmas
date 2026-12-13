import { ExperienceController } from '../ui/ExperienceController';
import { Personalization, sceneSettings, defaults } from '../personalization/config';
import { editor } from '../ui/PersonalizationEditor';
import { cocoCameras } from '../characters/coco/CocoCharacter';
import { Vector3 } from 'three';
import { Engine } from '../core/Engine';
import { lightingPresets } from '../renderer/lighting/LightingPreset';
import { decorationCameras } from '../scene/decorations/DecorationSystem';
import { decorationThemes, lightAnimations } from '../scene/decorations/DecorationTheme';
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
import { CinematicControls, chapterTime } from '../ui/CinematicControls';
import { AudioControls } from '../ui/AudioControls';

const instances = new WeakMap<HTMLElement, Application>();
const scenes = {
  lab: (renderer) => new ChristmasLab(renderer),
  tree: (renderer, events) => new ChristmasTreeScene(renderer, events),
  winter: (renderer, events) => new ChristmasTreeScene(renderer, events, 'winter'),
} satisfies SceneFactories;
type SceneId = keyof typeof scenes;

export class Application {
  private readonly experience: ExperienceController;
  private engine?: Engine;
  private readonly listeners = new AbortController();
  private readonly motion = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly settings: SettingsManager;
  private readonly debug: DebugPanel;
  private readonly filmControls: CinematicControls;
  private readonly audioControls: AudioControls;
  private readonly form: HTMLFormElement;
  private readonly panel: HTMLElement;
  private readonly message: HTMLElement;
  private readonly retry: HTMLButtonElement;
  private readonly treeCamera: HTMLSelectElement;
  private readonly treeForm: HTMLFormElement;
  private readonly treeDebug: HTMLFormElement;
  private readonly params = new URLSearchParams(location.search);
  private readonly captureMode = this.params.has('capture');
  private readonly cards = new Personalization(!this.captureMode);
  private readonly opened = new Set<string>();
  private readonly captureAudio = this.captureMode && this.params.has('captureAudio');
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
    if (this.captureMode && this.params.get('coco') === 'off') this.settings.update({ cocoEnabled: false });
    if (this.captureMode && this.params.get('decorations') === 'off') this.settings.update({ decorationsEnabled: false });
    const captureQuality = this.params.get('quality');
    if (this.captureMode && captureQuality) this.settings.update({ quality: captureQuality as Settings['quality'] });
    this.form = root.querySelector('#render-settings')!;
    this.form.querySelector('select[name="lightingPreset"]')!.replaceChildren(
      ...Object.keys(lightingPresets).map((preset) => new Option(preset)),
    );
    this.form.querySelector('select[name="decorationTheme"]')!.replaceChildren(...decorationThemes.map(value => new Option(value)));
    this.form.querySelector('select[name="fairyLightAnimation"]')!.replaceChildren(...lightAnimations.map(value => new Option(value)));
    this.panel = root.querySelector('#lab-panel')!;
    this.message = root.querySelector('#render-status')!;
    this.retry = root.querySelector('#retry')!;
    this.treeCamera = root.querySelector('#tree-camera')!;
    this.treeForm = root.querySelector('#tree-options')!;
    this.treeDebug = root.querySelector('#tree-debug')!;
    this.debug = new DebugPanel(root.querySelector('#statistics')!);
    const options = { signal: this.listeners.signal };
    this.audioControls = new AudioControls(root, this.settings, () => this.engine, this.captureMode && !this.captureAudio, options.signal);
    this.filmControls = new CinematicControls(root, () => this.engine, options.signal, () => this.audioControls.resumePreferred());
    this.experience = new ExperienceController(root, () => this.engine, this.filmControls, options.signal,
      this.captureMode, () => this.updateMotion(), id => this.interact(id), this.cards);
    const refreshLetter = () => {
      const c = this.cards.current;
      this.opened.clear();
      this.filmControls.card = c;
      const greeting = root.querySelector<HTMLElement>('#gift-greeting')!;
      greeting.hidden = true;
      greeting.replaceChildren();
      for (const field of root.querySelectorAll('.film-greeting > *, .film-bar output')) field.textContent = '';
      for (const label of root.querySelectorAll('.pet-name')) label.textContent = c.pet;
      c.gifts.forEach((gift, i) => (root.querySelector(['#gift', '#gift3', '#gift4'][i])!.textContent = gift.name));
      if (this.cards.saved || c !== defaults) this.settings.update(sceneSettings(c), false);
    };
    refreshLetter();
    editor(
      root,
      this.cards,
      () => this.engine,
      (message) => {
        refreshLetter();
        if (this.cards.current === defaults) this.settings.update(sceneSettings(defaults));
        this.apply();
        this.experience.notify(message);
      },
      options.signal,
    );
    let press: { id: number; x: number; y: number } | undefined;
    const pickAt = (event: PointerEvent) => {
      const engine = this.engine;
      const scene = engine?.scenes.current;
      if (!(scene instanceof ChristmasTreeScene) || !engine || engine.film.active || !(event.target instanceof HTMLCanvasElement)) return;
      const bounds = event.target.getBoundingClientRect();
      return scene.pick((event.clientX - bounds.left) / bounds.width * 2 - 1,
        1 - (event.clientY - bounds.top) / bounds.height * 2, engine.camera.camera);
    };
    root.addEventListener('pointerdown', event => {
      press = undefined;
      if (root.hasAttribute('data-clean') || !['welcome', 'explore', 'cinema'].includes(this.experience.mode)) return;
      if (event.target instanceof HTMLCanvasElement && event.isPrimary && event.button === 0) {
        press = { id: event.pointerId, x: event.clientX, y: event.clientY };
      }
    }, options);
    root.addEventListener('pointermove', event => {
      const engine = this.engine;
      if (press?.id === event.pointerId &&
          Math.hypot(press.x - event.clientX, press.y - event.clientY) > 6) {
        press = undefined;
        if (!engine?.film.active) return;
        engine.film.exit(engine.camera, engine.loop.time.elapsedTime, true);
        engine.requestRender();
        this.filmControls.update();
      }
      const scene = this.engine?.scenes.current;
      if (press || event.buttons || event.pointerType === 'touch' || this.experience.mode !== 'explore' ||
          !(scene instanceof ChristmasTreeScene)) return;
      const id = pickAt(event);
      const changed = scene.decorations?.hover(id === 'coco' ? undefined : id);
      const canvas = root.querySelector('canvas')!;
      canvas.style.cursor = id ? 'pointer' : '';
      if (changed) this.engine?.requestRender();
    }, options);
    root.addEventListener('pointerup', event => {
      const start = press;
      press = undefined;
      if (start?.id !== event.pointerId || Math.hypot(start.x - event.clientX, start.y - event.clientY) > 6) return;
      const id = pickAt(event);
      if (id) this.interact(id);
    }, options);
    root.addEventListener('christmas-gift', event => {
      const detail = (event as CustomEvent).detail;
      const engine = this.engine;
      const scene = engine?.scenes.current;
      if (scene instanceof ChristmasTreeScene && detail?.position instanceof Vector3) {
        scene.coco?.gift(detail);
        if (!engine?.film.active) engine?.audio.effect(detail.opened ? 'gift-open' : 'gift-close', detail.position,
          `${detail.opened ? 'open' : 'close'}:${detail.id}`, .28);
      }
    }, options);
    root.addEventListener('christmas-coco', () => {
      const engine = this.engine;
      const scene = engine?.scenes.current;
      if (engine && !engine.film.active && scene instanceof ChristmasTreeScene && scene.coco?.audioPosition) {
        engine.audio.effect(Math.random() < .55 ? 'coco-soft' : 'coco', scene.coco.audioPosition, 'coco-greet', 2.8);
      }
    }, options);
    root.addEventListener('pointerleave', () => {
      const scene = this.engine?.scenes.current;
      if (scene instanceof ChristmasTreeScene && scene.decorations?.hover(undefined)) this.engine?.requestRender();
      root.querySelector('canvas')!.style.cursor = '';
    }, options);
    root.addEventListener('pointercancel', () => { press = undefined; }, options);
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
      const patch = { [input.name]: value, ...(input.name === 'decorationTheme' ? { bulbTheme: '' as const } : {}) };
      this.settings.update(patch);
      this.apply();
    }, options);
    this.treeCamera.addEventListener('change', () => {
      const engine = this.engine;
      if (!engine?.scenes.current?.cameraProfile) return;
      if (engine.loop.time.paused || this.reduced || this.sceneId !== 'winter') engine.setCameraPreset(this.treeCamera.value);
      else engine.camera.selectPreset(this.treeCamera.value, true);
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
    this.root.setAttribute('aria-busy', 'true');
    let canvas = this.root.querySelector('canvas')!;
    if (replace) {
      this.experience.reset();
      const replacement = canvas.cloneNode() as HTMLCanvasElement;
      canvas.replaceWith(replacement);
      canvas = replacement;
    }
    canvas.hidden = false;
    this.showStatus('');
    try {
      const engine = new Engine(canvas, this.settings.current, (message, failed) => {
        this.showStatus(message, failed);
      }, () => {
        if (this.root.ariaBusy === 'true') this.root.ariaBusy = 'false';
        this.refreshDebug();
        this.filmControls.update();
        this.audioControls.refresh();
      }, scenes, this.sceneId, this.captureMode);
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
          film: {
            play: () => this.filmControls.command('play'),
            pause: () => { engine.film.timeline.pause(); engine.requestRender(); },
            seek: time => this.filmControls.seek(time),
            greeting: (title, subtitle) => this.filmControls.setGreeting(title, subtitle),
            capture: (time = 0) => { engine.pause('capture'); engine.film.timeline.pause(); this.filmControls.seek(time); },
            chapter: index => {
              const time = chapterTime(index);
              if (time !== undefined) { engine.pause('capture'); engine.film.timeline.pause(); this.filmControls.seek(time); }
            },
            state: () => ({
              active: engine.film.active, time: engine.film.timeline.time, playback: engine.film.timeline.state,
              chapter: engine.film.timeline.chapter.title, camera: engine.camera.state, mode: engine.camera.mode,
              focus: engine.camera.focusDistance, story: engine.film.story,
            }),
          },
          settings: (patch) => { this.settings.update(patch); this.apply(); },
          capture: (seconds = 0) => {
            engine.film.exit(engine.camera, engine.loop.time.elapsedTime);
            const scene = engine.scenes.current;
            if (scene instanceof ChristmasTreeScene) scene.coco?.seek(seconds);
            engine.capture(seconds);
          },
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
          gift: id => this.toggleGift(id),
          lightSequence: progress => {
            this.treeScene.decorations?.setLightingSequence(progress);
            engine.requestRender();
          },
          ready: async () => {
            if (this.sceneId === 'lab') return;
            const scene = this.treeScene;
            await scene.settled();
            await scene.coco?.ready;
          },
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

  private lastPet = -Infinity;

  private interact(id: string) {
    const engine = this.engine;
    const scene = engine?.scenes.current;
    if (!engine || engine.film.active || !(scene instanceof ChristmasTreeScene)) return;
    if (id === 'coco') {
      if (performance.now() - this.lastPet < 950 || !scene.coco?.click(engine.camera.camera)) return;
      this.lastPet = performance.now();
      this.root.dispatchEvent(new CustomEvent('christmas-coco', { detail: { kind: 'greeting' }, bubbles: true }));
      this.experience.notify(this.cards.current.pet+' says hello');
      engine.requestRender();
    } else this.toggleGift(id === 'gift' ? scene.decorations?.heroGift?.id ?? '' : id);
  }

  private toggleGift(id: string) {
    const scene = this.engine?.scenes.current;
    if (!(scene instanceof ChristmasTreeScene)) return;
    const gifts = this.cards.current.gifts;
    const gift = gifts.find((g) => g.id === id) ?? gifts[0];
    const earlier = gifts.find((g) => g.order && g.order < gift.order && !this.opened.has(g.id));
    if (earlier) {
      this.experience.notify('Open ' + earlier.name + ' first');
      return;
    }
    const event = scene.decorations?.toggleGift(id, this.reduced);
    if (!event) return;
    const greeting = this.root.querySelector<HTMLElement>('#gift-greeting')!;
    if (event.opened) this.opened.add(gift.id);
    event.greeting = gift.body;
    greeting.style.borderColor = gift.color;
    const heading = document.createElement('strong');
    heading.style.color = gift.color;
    heading.textContent = gift.title;
    greeting.replaceChildren(heading, gift.body);
    if (gift.signature) greeting.append('\n— ' + gift.signature);
    greeting.hidden = !event.opened;
    this.root.dispatchEvent(new CustomEvent('christmas-gift', { detail: event, bubbles: true }));
    this.engine?.requestRender();
    return event;
  }

  private showStatus(message: string, failed = false) {
    this.root.toggleAttribute('data-recovery', !!message);
    if (message) this.root.ariaBusy = 'false';
    this.root.querySelector<HTMLElement>('.dock')!.inert = !!message;
    this.message.textContent = message;
    this.message.hidden = !message;
    this.retry.hidden = !failed;
  }

  private visibility() {
    if (document.hidden) this.engine?.pause('visibility');
    else this.engine?.resume('visibility');
  }

  private get reduced() {
    return this.settings.current.reducedMotion || (this.motion.matches && !this.captureMode);
  }

  private updateMotion() {
    const engine = this.engine;
    if (!engine) return;
    // Keep the loop available for interactive orbit controls while freezing scene time.
    const reduced = this.reduced;
    this.experience.motion(reduced);
  }

  private apply() {
    const settings = this.settings.current;
    this.experience.sync(settings);
    this.updateMotion();
    this.engine?.configure(settings);
    this.audioControls.refresh(true);
    for (const input of this.form.querySelectorAll('input[name], select[name]')) {
      const control = input as HTMLInputElement | HTMLSelectElement;
      const value = settings[control.name as keyof Settings];
      if (control instanceof HTMLInputElement && control.type === 'checkbox') control.checked = Boolean(value);
      else control.value = String(value);
    }
    this.panel.querySelector('dl')!.hidden = !settings.debug;
    this.form.querySelector<HTMLElement>('[data-particle-debug]')!.hidden = !settings.debug;
    this.treeDebug.hidden = this.sceneId === 'lab' || !settings.debug;
    this.form.querySelector<HTMLElement>('[data-environment-settings]')!.hidden = this.sceneId !== 'winter' || !settings.debug;
    this.form.querySelector<HTMLElement>('[data-decoration-settings]')!.hidden = this.sceneId !== 'winter';
    this.form.querySelector<HTMLElement>('[data-coco-settings]')!.hidden = this.sceneId !== 'winter';
    this.form.querySelector<HTMLElement>('[data-coco-debug]')!.hidden = !settings.debug;
    this.form.querySelector<HTMLElement>('[data-decoration-debug]')!.hidden = !settings.debug;
    if (this.sceneId !== 'winter' || !settings.decorationsEnabled || !settings.giftsEnabled || !settings.environmentEnabled) {
      this.root.querySelector<HTMLElement>('#gift-greeting')!.hidden = true;
    }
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
    this.root.querySelector<HTMLDetailsElement>('#particle-controls')!.open = this.sceneId === 'tree';
    if (this.sceneId !== 'winter') {
      this.experience.reset();
      this.updateMotion();
    }
    this.filmControls.update();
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
    const options: Record<string, string> = { ...environmentCameraPresets, ...treeCameraPresets, ...decorationCameras, ...cocoCameras };
    if (this.sceneId === 'winter') Object.assign(options, {
      winter: 'Winter', decorated: 'Christmas Tree', 'star-front': 'Golden Star', ornament: 'Ornaments',
      'coco-overview': 'Coco', gifts: 'Christmas Gifts', cottage: 'Winter Cottage',
    });
    for (const id of Object.keys(cocoCameras))
      options[id] = options[id].replace('Coco', () => this.cards.current.pet);
    const names = profile
      ? Object.keys(profile.presets)
      : this.sceneId === 'winter' && this.settings.current.environmentEnabled
        ? Object.keys(options)
        : Object.keys(treeCameraPresets);
    if (
      this.treeCamera.options.length !== names.length ||
      names.some((id, i) => {
        const option = this.treeCamera.options[i];
        return option.value !== id || option.text !== options[id];
      })
    ) {
      this.treeCamera.replaceChildren(...names.map((id) => new Option(options[id as keyof typeof options], id)));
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
      film: {
        play(): void;
        pause(): void;
        seek(time: number): void;
        greeting(title: string, subtitle: string): void;
        capture(time?: number): void;
        chapter(index: number): void;
        state(): object;
      };
      remount(): Application;
      switchScene(id: SceneId): Promise<void>;
      camera(preset: string): void;
      treeOptions(patch: Partial<Omit<TreeConfig, 'quality'>>, force?: boolean): Promise<void>;
      treeDebug(patch: Partial<TreeDebugOptions>): void;
      environmentOptions(patch?: Partial<EnvironmentConfig>, force?: boolean): void;
      gift(id: string): { id: string; opened: boolean; greeting: string } | undefined;
      lightSequence(progress: number): void;
      ready(): Promise<void>;
    };
  }
}
