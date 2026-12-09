import { buses, type AudioBus, type AudioSettings } from './AudioSettings';

export class AudioMixer {
  readonly gains: Record<AudioBus, GainNode>;
  readonly output: DynamicsCompressorNode;

  constructor(private readonly context: AudioContext) {
    this.gains = {
      master: context.createGain(), music: context.createGain(), ambience: context.createGain(),
      spatial: context.createGain(), sfx: context.createGain(), ui: context.createGain(),
    };
    this.output = context.createDynamicsCompressor();
    this.output.threshold.value = -9;
    this.output.knee.value = 4;
    this.output.ratio.value = 8;
    this.output.attack.value = .006;
    this.output.release.value = .18;
    for (const bus of buses) {
      this.gains[bus].gain.value = 0;
      if (bus !== 'master') this.gains[bus].connect(this.gains.master);
    }
    this.gains.master.connect(this.output).connect(context.destination);
  }

  configure(settings: AudioSettings) {
    for (const bus of buses) {
      const gain = this.gains[bus].gain;
      const now = this.context.currentTime;
      gain.cancelScheduledValues(now);
      gain.setTargetAtTime(settings[`${bus}Muted`] ? 0 : settings[`${bus}Volume`], now, .026);
    }
  }

  dispose() {
    for (const bus of buses) this.gains[bus].disconnect();
    this.output.disconnect();
  }
}
