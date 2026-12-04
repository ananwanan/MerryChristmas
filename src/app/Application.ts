import { Engine } from '../core/Engine';
import { ChristmasLab } from '../scene/validation/ChristmasLab';
import { SettingsManager, type Settings } from '../settings/SettingsManager';
import { DebugPanel } from '../ui/DebugPanel';

const instances = new WeakMap<HTMLElement, Application>();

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
  private readonly captureMode = new URLSearchParams(location.search).has('capture');

  static mount(root: HTMLElement) {
    const existing = instances.get(root);
    if (existing) return existing;
    const app = new Application(root);
    instances.set(root, app);
    return app;
  }

  private constructor(private readonly root: HTMLElement) {
    this.settings = new SettingsManager(!this.captureMode);
    this.form = root.querySelector('form')!;
    this.panel = root.querySelector('#lab-panel')!;
    this.message = root.querySelector('#render-status')!;
    this.retry = root.querySelector('#retry')!;
    this.debug = new DebugPanel(root.querySelector('#statistics')!);
    const options = { signal: this.listeners.signal };
    root.querySelector('#reset-camera')!.addEventListener('click', () => this.engine?.resetCamera(), options);
    root.querySelector('#reset-settings')!.addEventListener('click', () => {
      this.settings.reset();
      this.apply();
    }, options);
    this.retry.addEventListener('click', () => this.initialize(true), options);
    this.form.addEventListener('input', (event) => {
      const input = event.target as HTMLInputElement | HTMLSelectElement;
      const patch = input instanceof HTMLSelectElement ? { quality: input.value as Settings['quality'] }
        : { [input.name]: input.type === 'checkbox' ? input.checked : input.valueAsNumber };
      this.settings.update(patch);
      this.apply();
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
      }, () => this.refreshDebug(), { lab: (renderer) => new ChristmasLab(renderer) }, 'lab');
      this.engine = engine;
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
    this.refreshDebug(true);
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
    };
  }
}
