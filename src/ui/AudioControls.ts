import { audioDefaults, buses, type AudioBus, type AudioSettings } from '../audio/AudioSettings';
import type { Engine } from '../core/Engine';
import type { SettingsManager } from '../settings/SettingsManager';

const labels: Record<AudioBus, string> = {
  master: 'Master', music: 'Music', ambience: 'Ambience', spatial: 'Spatial', sfx: 'Effects', ui: 'UI',
};

export class AudioControls {
  private readonly panel: HTMLDetailsElement;
  private readonly enable: HTMLButtonElement;
  private readonly mute: HTMLButtonElement;
  private readonly status: HTMLElement;
  private readonly inputs: HTMLInputElement[] = [];
  private nextRefresh = 0;

  constructor(root: HTMLElement, private readonly settings: SettingsManager, private readonly engine: () => Engine | undefined,
    private readonly hidden: boolean, signal: AbortSignal) {
    this.panel = root.querySelector('#audio-panel')!;
    this.enable = root.querySelector('#enable-sound')!;
    this.mute = root.querySelector('#mute-sound')!;
    this.status = root.querySelector('#audio-status')!;
    const form = root.querySelector<HTMLFormElement>('#audio-settings')!;
    form.replaceChildren();
    this.panel.hidden = hidden;
    for (const bus of buses) {
      const row = document.createElement('div');
      const label = document.createElement('label');
      const input = this.input(`${bus}Volume`, 'range');
      label.htmlFor = input.id;
      label.textContent = labels[bus];
      const mute = this.input(`${bus}Muted`, 'checkbox');
      mute.setAttribute('aria-label', `Mute ${labels[bus].toLowerCase()}`);
      const muteLabel = document.createElement('label');
      muteLabel.append(mute, 'Mute');
      row.append(label, input, muteLabel);
      form.append(row);
    }
    const spatial = document.createElement('label');
    spatial.append(this.input('spatialAudioEnabled', 'checkbox'), '3D positioning');
    form.append(spatial);
    const options = { signal };
    form.addEventListener('submit', event => event.preventDefault(), options);
    form.addEventListener('input', event => {
      const input = event.target as HTMLInputElement;
      this.update({ [input.name]: input.type === 'range' ? input.valueAsNumber : input.checked });
    }, options);
    this.enable.addEventListener('click', () => {
      this.update({ audioEnabled: true, masterMuted: false });
      void this.enableAudio(true);
    }, options);
    this.mute.addEventListener('click', () => {
      this.update({ masterMuted: !this.settings.current.masterMuted });
      this.engine()?.audio.effect('ui');
    }, options);
    root.querySelector('#reset-audio')!.addEventListener('click', () => this.update(audioDefaults), options);
    this.refresh(true);
  }

  resumePreferred() {
    if (this.settings.current.audioEnabled) void this.enableAudio();
  }

  private async enableAudio(retry = false) {
    const engine = this.engine();
    if (!engine || this.hidden || (!retry && engine.audio.running)) return;
    await engine.audio.enable(true);
    engine.requestRender();
    this.refresh(true);
  }

  private input(name: keyof AudioSettings, type: 'range' | 'checkbox') {
    const input = document.createElement('input');
    input.type = type;
    input.name = name;
    input.id = 'sound-' + name;
    if (type === 'range') {
      input.min = '0';
      input.max = '1';
      input.step = '.01';
    }
    this.inputs.push(input);
    return input;
  }

  refresh(force = false) {
    if (this.hidden || (!force && performance.now() < this.nextRefresh)) return;
    this.nextRefresh = performance.now() + 250;
    const audio = this.engine()?.audio;
    const settings = this.settings.current;
    const running = settings.audioEnabled && audio?.running;
    const message = settings.audioEnabled ? audio?.status ?? '' : '';
    this.enable.hidden = !!running && !message.startsWith('Some');
    this.enable.textContent = running ? 'Retry sound files' : 'Enable Sound';
    this.mute.hidden = !running;
    this.mute.textContent = settings.masterMuted ? 'Unmute' : 'Mute';
    this.mute.setAttribute('aria-pressed', String(settings.masterMuted));
    if (message !== this.status.textContent) this.status.textContent = message;
    if (!force) return;
    for (const input of this.inputs) {
      const value = settings[input.name as keyof AudioSettings];
      if (typeof value === 'number') input.valueAsNumber = value;
      else input.checked = value;
    }
  }

  private update(patch: Partial<AudioSettings>) {
    this.settings.update(patch);
    const engine = this.engine();
    engine?.configureAudio(this.settings.current);
    engine?.requestRender();
    this.refresh(true);
  }
}
