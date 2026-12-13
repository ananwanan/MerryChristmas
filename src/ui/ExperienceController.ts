import type { Personalization } from '../personalization/config';
import { photograph } from '../greeting/GreetingRenderer';
import { downloadPhotograph } from '../photography/ScreenshotService';
import type { Engine } from '../core/Engine';
import type { Settings } from '../settings/SettingsManager';
import type { CinematicControls } from './CinematicControls';

export class ExperienceController {
  private frozen = false;
  private surface: 'explore' | 'photo' | 'greeting' = 'explore';

  // The director is the sole owner of cinematic playback, including capture calls.
  get mode() {
    if (this.root.hasAttribute('data-recovery')) return 'recovery';
    if (this.root.ariaBusy === 'true') return 'loading';
    if (this.surface === 'greeting') return 'greeting';
    if (this.engine()?.film.active) return 'cinema';
    if (this.surface === 'photo') return 'photo';
    return this.welcome.hidden || this.root.dataset.scene !== 'winter' ? 'explore' : 'welcome';
  }

  private timeout = 0;

  private readonly panel: HTMLDetailsElement;
  private readonly sound: HTMLDetailsElement;
  private readonly welcome: HTMLElement;

  constructor(private root: HTMLElement, private engine: () => Engine | undefined, film: CinematicControls,
    signal: AbortSignal, capture: boolean, motion: () => void, interact: (kind: string) => void, cards: Personalization) {
    const q = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
    const click = (selector: string, run: () => void) => q(selector).addEventListener('click', run, { signal });

    this.panel = q('#lab-panel');
    this.sound = q('#audio-panel');
    this.welcome = q('.welcome');
    q('[data-action=audio]').hidden = this.sound.hidden;
    q('#notice').hidden = true;
    q('#gift-greeting').hidden = true;
    const help = q<HTMLDialogElement>('dialog');
    root.addEventListener('christmas-gift', () => { q('#notice').hidden = true; }, { signal });
    this.reset();
    root.removeAttribute('data-recovery');
    this.welcome.hidden = true;
    const seen = () => { try { return localStorage.getItem('christmas.welcome') === '1'; } catch { return false; } };
    if (!capture && !seen()) this.welcome.hidden = false;
    const dismiss = () => {
      if (this.welcome.hidden) return;
      this.welcome.hidden = true;
      try { localStorage.setItem('christmas.welcome', '1'); } catch { /* session only */ }
    };
    for (const panel of [this.panel, this.sound]) {
      panel.open = false;
      panel.addEventListener('toggle', () => {
        if (panel.open) (panel === this.panel ? this.sound : this.panel).open = false;
      }, { signal });
    }
    let exporting: AbortController | undefined;
    const close = () => { this.panel.open = this.sound.open = false; };
    const mode = (next: 'photo' | 'greeting' | 'explore') => {
      close();
      if (next !== 'explore' && this.mode !== 'explore') return;
      if (this.surface === 'greeting') film.command('exit');
      root.dataset.mode = this.surface = next;
      q('#studio').hidden = next !== 'photo';
      q('#postcard').hidden = next !== 'greeting';
      this.frozen = false;
      motion();
      const proof = q<HTMLImageElement>('#proof');
      proof.hidden = true;
      proof.removeAttribute('src');
      proof.alt = '';
      exporting?.abort();
      if (next === 'greeting') {
        film.command('card');
        const c = cards.current;
        const [w, h] = c.size.split('x').map(Number);
        const scale = Math.min(1, 1920 / Math.max(w, h));
        try {
          const image = photograph(engine()!, c, Math.round(w * scale), Math.round(h * scale)).canvas;
          try {
            proof.src = image.toDataURL();
          } finally {
            image.width = 0;
          }
          proof.alt = [c.recipient, c.title, c.subtitle, c.body, c.signature, c.sender, c.pet, c.date].join(' ');
          proof.hidden = false;
        } catch {
          this.notify('Preview unavailable. Try again.');
        }
      }
      q(next === 'greeting' ? '#save-card' : next === 'photo' ? '#freeze' : '#explore').focus();
    };
    const clean = () => {
      dismiss();
      close();
      if (root.toggleAttribute('data-clean')) this.notify('Tap the scene or press H to return');
      else q('#notice').hidden = true;
    };
    root.addEventListener('click', event => {
      dismiss();
      if (!(event.target instanceof HTMLCanvasElement)) q('#notice').hidden = true;
      if (!(event.target as Element).closest('#audio-panel, #lab-panel')) close();
      if (root.hasAttribute('data-clean')) clean();
    }, { signal, capture: true });
    click('#skip', () => q('#explore').focus());
    click('#help', () => help.showModal());
    click('#hide', clean);
    click('#photo', () => mode('photo'));
    click('#card', () => mode('greeting'));
    click('#back', () => mode('explore'));
    click('#return', () => mode('explore'));
    click('#explore', () => {
      q('.encounters').hidden = !q('.encounters').hidden;
      q('#explore').setAttribute('aria-expanded', String(!q('.encounters').hidden));
      if (!q('.encounters').hidden) this.notify('Drag to orbit · Pinch or scroll to zoom');
    });
    click('#pet', () => interact('coco'));
    click('#gift3', () => interact('gift-3'));
    click('#gift4', () => interact('gift-4'));
    click('#gift', () => interact('gift'));
    click('#freeze', () => { this.frozen = !this.frozen; motion(); });
    const fullscreen = async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await root.requestFullscreen();
      } catch { this.notify('Fullscreen unavailable. Continue in this window.'); }
    };
    click('#full', fullscreen);
    click('[data-action=full]', fullscreen);
    click('[data-action=hide]', clean);
    click('[data-action=audio]', () => {
      this.panel.open = false;
      this.sound.open = true;
      this.sound.querySelector('summary')!.focus();
    });
    click('[data-action=camera]', () => {
      close();
      const camera = q<HTMLSelectElement>('#tree-camera');
      camera.focus();
      try { camera.showPicker?.(); } catch { /* Keyboard focus still allows selection. */ }
    });
    click('[data-action=reset]', () => q('#reset-camera').click());
    root.addEventListener('toggle-fullscreen', fullscreen, { signal });
    document.addEventListener('fullscreenchange', () => {
      for (const button of root.querySelectorAll('#full,[data-film=fullscreen]'))
        button.setAttribute('aria-pressed', String(!!document.fullscreenElement));
    }, { signal });
    window.addEventListener('keydown', event => {
      if (root.querySelector('dialog[open]') || event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
      if (event.key === 'Escape') {
        const panel = [this.panel, this.sound].find(p => p.open);
        if (panel) { close(); panel.querySelector('summary')!.focus(); }
        else if (document.fullscreenElement) return;
        else if (root.hasAttribute('data-clean')) clean();
        else if (this.surface !== 'explore') mode('explore');
        else if (!this.welcome.hidden) dismiss();
        else return;
        event.preventDefault();
      } else if (event.key.toLowerCase() === 'h' && !root.hasAttribute('data-cinema') &&
        !(event.target as Element)?.closest?.('input,select,textarea,[contenteditable]')) clean();
    }, { signal, capture: true });

    const atmosphere = q('#atmosphere');
    for (const key of ['snowEnabled','snowDensity','auroraEnabled','magicRibbonEnabled','fairyLightsEnabled',
      'decorationTheme','cocoEnabled','cottageEnabled']) {
      const label = q('[name=' + key + ']').closest('label')!.cloneNode(true) as HTMLElement;
      const field = label.querySelector('input,select')!;
      if (key === 'magicRibbonEnabled') label.lastChild!.textContent = ' Magic particles';
      if (key === 'snowEnabled') label.lastChild!.textContent = ' Winter snow';
      field.removeAttribute('name');
      field.setAttribute('data-setting', key);
      atmosphere.append(label);
    }
    const proxies = Array.from(root.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-setting]'));
    for (const field of proxies) field.addEventListener('input', event => {
      event.stopPropagation();
      const original = q<HTMLInputElement>('[name=' + field.dataset.setting + ']');
      if (field instanceof HTMLInputElement && field.type === 'checkbox') original.checked = field.checked;
      else original.value = field.value;
      original.dispatchEvent(new Event('input', { bubbles: true }));
    }, { signal });
    signal.addEventListener('abort', () => {
      clearTimeout(this.timeout);
      atmosphere.querySelectorAll('label').forEach(label => label.remove());
      help.close();
    });
    const save = async (card: boolean) => {
      const current = engine();
      if (!current) return;
      const button = q<HTMLButtonElement>(card ? '#save-card' : '#save');
      if (exporting) return;
      exporting = new AbortController();
      button.disabled = true;
      try {
        await downloadPhotograph(
          current,
          q<HTMLSelectElement>('#size').value,
          card,
          q<HTMLInputElement>('#letter').checked,
          cards.current,
          AbortSignal.any([signal, exporting.signal]),
        );
      } catch {
        if (!signal.aborted) this.notify('Could not save. Try a smaller size in Photo Mode.');
      } finally {
        exporting = undefined;
        button.disabled = false;
      }
    };
    click('#save', () => void save(false));
    click('#save-card', () => void save(true));
  }

  reset() {
    this.frozen = false;
    this.root.dataset.mode = this.surface = 'explore';
    this.root.removeAttribute('data-clean');
    const proof = this.root.querySelector<HTMLImageElement>('#proof')!;
    proof.removeAttribute('src');
    proof.alt = '';
    for (const element of this.root.querySelectorAll<HTMLElement>('#studio,#postcard,#proof,#notice,.encounters')) element.hidden = true;
    this.root.querySelector('#explore')!.setAttribute('aria-expanded','false');
  }

  notify(message: string) {
    const notice = this.root.querySelector<HTMLElement>('#notice')!;
    notice.textContent = message;
    notice.hidden = false;
    clearTimeout(this.timeout);
    this.timeout = window.setTimeout(() => { notice.hidden = true; }, 3200);
  }

  motion(reduced: boolean) {
    this.root.toggleAttribute('data-reduced', reduced);
    const button = this.root.querySelector<HTMLButtonElement>('#freeze')!;
    button.disabled = reduced;
    button.textContent = reduced ? 'Reduced motion' : this.frozen ? 'Resume' : 'Freeze';
    const engine = this.engine();
    if (engine) engine.loop.time.timeScale = this.frozen || reduced ? 0 : 1;
  }

  sync(settings: Settings) {
    for (const field of this.root.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-setting]')) {
      const value = settings[field.dataset.setting as keyof Settings];
      if (field instanceof HTMLInputElement && field.type === 'checkbox') field.checked = !!value;
      else field.value = String(value);
    }
    const dof = this.root.querySelector<HTMLInputElement>('#studio [data-setting=depthOfField]')!;
    dof.disabled = !settings.postProcessing || !['High','Ultra'].includes(settings.quality) || !this.engine()?.renderer.capabilities.hdr;
    dof.title = dof.disabled ? 'Requires HDR post-processing and High or Ultra' : '';
    this.root.querySelector<HTMLInputElement>('#studio [data-setting=aperture]')!.disabled = dof.disabled || !settings.depthOfField;
    this.root.querySelector<HTMLButtonElement>('#pet')!.disabled = !settings.environmentEnabled || !settings.cocoEnabled || !settings.cocoInteractionEnabled;
    for(const button of this.root.querySelectorAll<HTMLButtonElement>('#gift,#gift3,#gift4')) button.disabled = !settings.decorationsEnabled || !settings.giftsEnabled || !settings.environmentEnabled;
  }
}
