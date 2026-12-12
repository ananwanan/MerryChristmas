import type { Engine } from '../core/Engine';
import { chapters } from '../cinematic/CinematicTimeline';

const clock = (seconds: number) => {
  const rounded = Math.floor(seconds);
  return Math.floor(rounded / 60) + ':' + String(rounded % 60).padStart(2, '0');
};

export class CinematicControls {
  private readonly panel: HTMLElement;
  private readonly range: HTMLInputElement;
  private readonly chapter: HTMLElement;
  private readonly toggle: HTMLButtonElement;
  private readonly bar: HTMLElement;
  private readonly greeting: HTMLElement;
  private readonly fade: HTMLElement;
  private readonly launch: HTMLButtonElement;
  private idleAt = 0;
  private hidden = false;
  private lastTime = -1;

  constructor(private readonly root: HTMLElement, private readonly engine: () => Engine | undefined, signal: AbortSignal,
    private readonly onPlay: () => void) {
    this.panel = root.querySelector('#film')!;
    this.range = this.panel.querySelector('input[type=range]')!;
    this.chapter = this.panel.querySelector('output')!;
    this.toggle = this.panel.querySelector('[data-film=toggle]')!;
    this.bar = this.panel.querySelector('.film-bar')!;
    this.greeting = this.panel.querySelector('.film-greeting')!;
    this.fade = this.panel.querySelector('.film-fade')!;
    this.launch = root.querySelector('#play-film')!;
    const options = { signal };
    this.launch.addEventListener('click', () => this.command('play'), options);
    this.bar.addEventListener('click', event => {
      const action = (event.target as HTMLElement).closest<HTMLButtonElement>('button')?.dataset.film;
      if (action) this.command(action);
    }, options);
    this.range.addEventListener('input', () => {
      this.engine()?.film.timeline.pause();
      this.seek(this.range.valueAsNumber);
    }, options);
    root.addEventListener('pointermove', () => this.wake(), options);
    root.addEventListener('pointerdown', () => this.wake(), options);
    root.addEventListener('focusin', () => this.wake(), options);
    window.addEventListener('keydown', event => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target instanceof Element ? event.target : undefined;
      if (target?.closest('textarea, input:not([type=range]), [contenteditable]')) return;
      if (event.key !== 'Escape' && target?.closest('input[type=range], select, button')) return;
      const engine = this.engine();
      if (!engine?.film.active || root.dataset.mode === 'greeting') return;
      this.wake();
      switch (event.key) {
        case ' ': this.command('toggle'); break;
        case 'Escape': if (document.fullscreenElement) return; this.command('exit'); break;
        case 'ArrowLeft': this.seek(engine.film.timeline.time - 5); break;
        case 'ArrowRight': this.seek(engine.film.timeline.time + 5); break;
        case 'Home': this.seek(0); break;
        default: return;
      }
      event.preventDefault();
    }, options);
  }

  seek(time: number) {
    const engine = this.engine();
    if (!engine?.film.enter(engine.scenes.current, engine.camera)) return;
    engine.film.timeline.seek(time);
    this.wake();
    engine.requestRender();
    this.update();
  }

  setGreeting(title: string, subtitle: string) {
    this.greeting.querySelector('strong')!.textContent = title;
    this.greeting.querySelector('span')!.textContent = subtitle;
  }

  command(action: string) {
    const engine = this.engine();
    if (!engine) return;
    const { film, camera, loop } = engine;
    const { timeline } = film;
    this.wake();
    switch (action) {
      case 'play':
        if (film.enter(engine.scenes.current, camera)) {
          this.onPlay();
          engine.resume('capture');
          timeline.play();
        }
        break;
      case 'toggle':
        if (timeline.state === 'playing') timeline.pause();
        else { this.onPlay(); engine.resume('capture'); timeline.play(); }
        break;
      case 'restart': this.onPlay(); engine.resume('capture'); timeline.restart(); break;
      case 'previous':
      case 'next': {
        const index = chapters.findIndex(chapter => chapter.time === timeline.chapter.time);
        this.seek(chapters[Math.max(0, index + (action === 'next' ? 1 : -1))]?.time ?? timeline.duration);
        break;
      }
      case 'skip': timeline.skip(); break;
      case 'card': timeline.pause(); this.seek(timeline.duration); break;
      case 'exit':
        film.exit(camera, loop.time.elapsedTime);
        this.update();
        this.launch.focus();
        break;
      case 'loop':
        timeline.loop = !timeline.loop;
        this.bar.querySelector('[data-film=loop]')?.setAttribute('aria-pressed', String(timeline.loop));
        break;
      case 'hide': this.hidden = true; break;
      case 'fullscreen':
        this.root.dispatchEvent(new Event('toggle-fullscreen'));
        break;
    }
    engine.requestRender();
    this.update();
  }

  update() {
    const engine = this.engine();
    const film = engine?.film;
    const active = film?.active ?? false;
    this.panel.hidden = !active;
    this.root.toggleAttribute('data-cinema', active);
    this.launch.hidden = active || engine?.scenes.current?.id !== 'winter';
    if (!film || !active) {
      this.lastTime = -1;
      return;
    }
    const { timeline } = film;
    const playing = timeline.state === 'playing';
    this.bar.classList.toggle('film-idle', playing && !this.bar.matches(':focus-within, :has(:active)') && performance.now() > this.idleAt);
    this.bar.classList.toggle('film-user-hidden', this.hidden);
    const label = playing ? 'Pause' : timeline.time === timeline.duration ? 'Replay' : 'Resume';
    if (this.toggle.textContent !== label) this.toggle.textContent = label;
    this.fade.style.opacity = String(film.fade);
    this.greeting.style.opacity = String(film.greeting);
    if (timeline.time === this.lastTime) return;
    this.lastTime = timeline.time;
    this.range.valueAsNumber = timeline.time;
    this.range.setAttribute('aria-valuetext', clock(timeline.time) + ' · ' + timeline.chapter.title);
    this.chapter.textContent = timeline.chapter.title + ' · ' + clock(timeline.time) + ' / ' + clock(timeline.duration);
  }

  private wake() {
    this.idleAt = performance.now() + 3500;
    this.hidden = false;
    this.bar.classList.remove('film-idle', 'film-user-hidden');
  }
}

export const chapterTime = (index: number) => chapters[index]?.preview;
