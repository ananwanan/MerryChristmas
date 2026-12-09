import { Vector3, type Camera } from 'three';
import type { CinematicTimeline, FilmCue } from '../cinematic/CinematicTimeline';
import { AudioAssets, manifest, type AssetId } from './AudioAssets';
import { AudioMixer } from './AudioMixer';
import { buses, type AudioSettings } from './AudioSettings';
import { cueSounds, playbackOffset, syncThreshold } from './AudioTransport';

type Point = Readonly<{ x: number; y: number; z: number }>;
type Voice = {
  id: AssetId; source: AudioBufferSourceNode; gain: GainNode; panner?: PannerNode;
  started: number; offset: number; level: number; retiring: boolean;
};
type Mode = 'silent' | 'explore' | 'cinema' | 'card';
const effects: AssetId[] = ['lights', 'ribbon', 'star', 'greeting', 'gift-open', 'gift-close', 'coco', 'coco-soft', 'purr', 'ui'];
const maxVoices = 20;
const maxSpatial = 6;
const origin = { x: 0, y: 0, z: 0 };

export class AudioEngine {
  private context?: AudioContext;
  private mixer?: AudioMixer;
  private assets?: AudioAssets;
  private readonly voices = new Set<Voice>();
  private readonly beds = new Map<AssetId, Voice>();
  private readonly cooldown = new Map<string, number>();
  private readonly unsubscribe: () => boolean;
  private readonly queued: FilmCue[] = [];
  private readonly cueCounts = new Map<string, number>();
  private readonly effectCounts = new Map<AssetId, number>();
  private readonly position = new Vector3();
  private readonly forward = new Vector3();
  private readonly up = new Vector3();
  private active = false;
  private unlocked = false;
  private disposed = false;
  private failure?: string;
  private unlocking?: Promise<boolean>;
  private mode: Mode = 'silent';
  private exploreOffset = 0;
  private revision = -1;
  private drift?: number;
  private maxDrift = 0;
  private corrections = 0;
  private limited = 0;
  private updateSpatialAt = 0;
  private spatialChanged = false;
  private recording?: MediaStreamAudioDestinationNode;
  private nextPurr = 0;

  get running() { return this.unlocked && this.context?.state === 'running'; }
  get status() {
    return this.failure ?? (this.assets?.failed.size ? 'Some sounds could not load' :
      this.assets?.loading ? 'Loading sound' : this.running ? '' : 'Sound is locked');
  }

  constructor(private readonly timeline: CinematicTimeline, private settings: Readonly<AudioSettings>,
    private readonly capture: boolean, private readonly filmGiftPosition: () => Point | undefined) {
    this.unsubscribe = timeline.subscribe(cue => {
      if (this.active && this.unlocked && this.context?.state === 'running' && timeline.playbackRate === 1) this.queued.push(cue);
    });
  }

  configure(settings: Readonly<AudioSettings>) {
    this.spatialChanged ||= settings.spatialAudioEnabled !== this.settings.spatialAudioEnabled;
    this.settings = settings;
    this.mixer?.configure(settings);
  }

  setActive(active: boolean) {
    if (this.active === active || this.disposed) return;
    this.active = active;
    if (!active) {
      this.queued.length = 0;
      this.stopAll(.035);
      this.mode = 'silent';
    } else if (this.unlocked && this.context?.state !== 'running') {
      void this.context?.resume().catch(() => {});
    }
  }

  resetScene() {
    this.queued.length = 0;
    this.cooldown.clear();
    this.nextPurr = 0;
    this.stopAll(.09);
    this.mode = 'silent';
  }

  enable(allowCapture = false) {
    if (this.disposed || (this.capture && !allowCapture)) return Promise.resolve(false);
    if (this.unlocking) return this.unlocking;
    this.unlocking = this.unlock().finally(() => { this.unlocking = undefined; });
    return this.unlocking;
  }

  private async unlock() {
    try {
      if (!this.context) {
        const Constructor = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Constructor) {
          this.failure = 'Sound is unavailable in this browser';
          return false;
        }
        try { this.context = new Constructor({ sampleRate: 32000, latencyHint: 'interactive' }); }
        catch { this.context = new Constructor(); }
        this.mixer = new AudioMixer(this.context);
        this.mixer.configure(this.settings);
        this.assets = new AudioAssets(this.context);
        this.context.addEventListener('statechange', this.onContextState);
      }
      await this.context.resume();
      if (this.disposed) return false;
      this.unlocked = this.context.state === 'running';
      this.failure = this.unlocked ? undefined : 'Sound is suspended. Try again';
      const assets = this.assets;
      if (this.unlocked && assets) {
        assets.retry();
        void assets.load('score');
        for (const id of effects) void assets.load(id);
      }
      return this.unlocked;
    } catch {
      if (!this.disposed) this.failure = 'Sound could not start. Try again';
      return false;
    }
  }

  private readonly onContextState = () => {
    if (this.context?.state !== 'running') {
      this.queued.length = 0;
      this.stopAll(0);
    }
  };

  update(camera: Camera, winter: boolean, film: boolean, wind: number, forest: boolean,
    hearth?: Point, coco?: Point, resting = false) {
    const ctx = this.context;
    if (!ctx || ctx.state !== 'running' || !this.unlocked || !this.active || !this.settings.audioEnabled) {
      if (this.voices.size) this.stopAll(.035);
      this.queued.length = 0;
      this.mode = 'silent';
      return;
    }
    const timeline = this.timeline;
    const mode: Mode = !winter ? 'silent' : !film ? 'explore' :
      timeline.time === timeline.duration && timeline.state !== 'playing' ? 'card' : 'cinema';
    const discontinuity = this.revision !== timeline.transportRevision;
    if (this.mode !== mode || discontinuity || this.spatialChanged) {
      const changedMode = this.mode !== mode;
      if (changedMode) this.stopBed('explore', .4);
      this.stopBed('score', changedMode ? .35 : .035);
      for (const voice of this.voices) {
        if (this.beds.get(voice.id) !== voice && !voice.retiring && voice.id !== 'score' && voice.id !== 'explore' &&
            (mode !== 'card' || voice.panner || discontinuity)) this.retire(voice, .035);
      }
      if (this.spatialChanged) this.stopBed('hearth', .12);
      this.mode = mode;
      this.revision = timeline.transportRevision;
      this.spatialChanged = false;
    }

    if (mode === 'silent' || (film && timeline.playbackRate !== 1)) {
      this.stopAll(.06);
      this.queued.length = 0;
      return;
    }
    if (ctx.currentTime >= this.updateSpatialAt) {
      this.updateSpatialAt = ctx.currentTime + 1 / 40;
      this.updateListener(camera);
    }
    this.drift = undefined;
    if (mode === 'explore') this.bed('explore', this.exploreOffset, .48);
    if (mode === 'cinema') {
      if (timeline.state === 'playing') this.alignScore(timeline.time);
      else this.stopBed('score', .035);
    }

    this.bed('wind', 0, .7, undefined, manifest.wind.gain * (.65 + wind * .27));
    if (forest) this.bed('forest', 0, .75);
    else this.stopBed('forest', .35);
    if (hearth && camera.position.distanceToSquared(hearth as Vector3) < 625) this.bed('hearth', 0, .5, hearth);
    else this.stopBed('hearth', .24);
    for (const voice of this.voices) {
      if (voice.id === 'coco' || voice.id === 'coco-soft' || voice.id === 'purr') {
        if (!coco) this.retire(voice, .04);
        else if (voice.panner) this.place(voice.panner, coco);
      }
    }
    if (mode === 'explore' && resting && coco && ctx.currentTime >= this.nextPurr && camera.position.distanceToSquared(coco as Vector3) < 25) {
      if (this.effect('purr', coco)) this.nextPurr = ctx.currentTime + 13 + Math.random() * 8;
    }
    for (const cue of this.queued) {
      this.cueCounts.set(cue.id, (this.cueCounts.get(cue.id) ?? 0) + 1);
      const id = cueSounds[cue.id];
      if (!id) continue;
      const point = id === 'coco-soft' ? coco : id === 'gift-open' ? this.filmGiftPosition() : undefined;
      if (!manifest[id].spatial || point) this.effect(id, point, `film:${cue.id}`, 0);
    }
    this.queued.length = 0;
  }

  private alignScore(time: number) {
    const voice = this.beds.get('score');
    if (voice && this.context) {
      this.drift = playbackOffset(voice.offset, this.context.currentTime - voice.started, this.timeline.duration, false) - time;
      this.maxDrift = Math.max(this.maxDrift, Math.abs(this.drift));
      if (Math.abs(this.drift) <= syncThreshold) return;
      this.corrections++;
      this.stopBed('score', .045);
    }
    this.bed('score', time, .07);
  }

  private bed(id: AssetId, offset: number, fade: number, point?: Point, level = manifest[id].gain) {
    const voice = this.beds.get(id);
    if (voice) {
      if (point && voice.panner) this.place(voice.panner, point);
      if (level !== voice.level) {
        voice.level = level;
        voice.gain.gain.setTargetAtTime(level, this.context!.currentTime, .28);
      }
      return;
    }
    if (!this.assets?.buffers.has(id)) {
      if (this.assets && !this.assets.loadingAsset(id)) void this.assets.load(id);
      return;
    }
    const created = this.start(id, fade, level, point, offset);
    if (created) this.beds.set(id, created);
  }

  effect(id: AssetId, point?: Point, group: string = id, delay = .38) {
    const context = this.context;
    if (!context || !this.active || !this.unlocked || context.state !== 'running' || !this.settings.audioEnabled ||
        this.mode === 'silent' || !this.assets?.buffers.has(id)) return false;
    if (context.currentTime < (this.cooldown.get(group) ?? -1)) {
      this.limited++;
      return false;
    }
    if (point && this.position.distanceToSquared(point as Vector3) > 625) return false;
    const voice = this.start(id, .012, manifest[id].gain, point);
    if (!voice) return false;
    this.cooldown.set(group, context.currentTime + delay);
    this.effectCounts.set(id, (this.effectCounts.get(id) ?? 0) + 1);
    return true;
  }

  private start(id: AssetId, fade: number, level: number, point?: Point, offset = 0) {
    const ctx = this.context!;
    const buffer = this.assets?.buffers.get(id);
    if (!buffer) return;
    if (this.voices.size >= maxVoices) { this.limited++; return; }
    const config = manifest[id];
    if (!config.loop && offset >= buffer.duration) return;
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    const voice: Voice = { id, source, gain, started: ctx.currentTime, offset: offset % buffer.duration, level, retiring: false };
    source.buffer = buffer;
    source.loop = config.loop;
    source.connect(gain);
    let output: AudioNode = gain;
    if (point && config.spatial && this.settings.spatialAudioEnabled) {
      let spatial = 0;
      for (const existing of this.voices) if (existing.panner) spatial++;
      if (spatial < maxSpatial) {
        try {
          const panner = ctx.createPanner();
          panner.panningModel = 'equalpower';
          panner.distanceModel = 'inverse';
          panner.refDistance = 1.6;
          panner.rolloffFactor = 1.1;
          panner.maxDistance = 25;
          this.place(panner, point);
          output = gain.connect(panner);
          voice.panner = panner;
        } catch {
          // Use the bus directly on implementations without a working panner.
        }
      } else { this.limited++; }
    }
    output.connect(this.mixer!.gains[config.bus]);
    gain.gain.setValueAtTime(0, voice.started);
    gain.gain.linearRampToValueAtTime(level, voice.started + fade);
    this.voices.add(voice);
    source.onended = () => this.release(voice);
    source.start(voice.started, voice.offset);
    return voice;
  }

  private updateListener(camera: Camera) {
    const listener = this.context!.listener;
    camera.getWorldPosition(this.position);
    camera.getWorldDirection(this.forward);
    this.up.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
    if (listener.positionX) {
      this.setPoint(listener.positionX, listener.positionY, listener.positionZ, this.position);
      this.setPoint(listener.forwardX, listener.forwardY, listener.forwardZ, this.forward);
      this.setPoint(listener.upX, listener.upY, listener.upZ, this.up);
    } else {
      listener.setPosition(this.position.x, this.position.y, this.position.z);
      listener.setOrientation(this.forward.x, this.forward.y, this.forward.z, this.up.x, this.up.y, this.up.z);
    }
  }

  private place(panner: PannerNode, point = origin) {
    if (panner.positionX) this.setPoint(panner.positionX, panner.positionY, panner.positionZ, point);
    else panner.setPosition(point.x, point.y, point.z);
  }

  private setPoint(x: AudioParam, y: AudioParam, z: AudioParam, point: Point) {
    if (x.value !== point.x) x.value = point.x;
    if (y.value !== point.y) y.value = point.y;
    if (z.value !== point.z) z.value = point.z;
  }

  private stopBed(id: AssetId, fade: number) {
    const voice = this.beds.get(id);
    if (!voice) return;
    if (id === 'explore' && this.context) {
      this.exploreOffset = playbackOffset(voice.offset, this.context.currentTime - voice.started, manifest.explore.seconds, true);
    }
    this.beds.delete(id);
    if (id === 'score' || id === 'explore') {
      for (const tail of this.voices) if (tail.id === id && tail.retiring) this.retire(tail, 0);
    }
    this.retire(voice, fade);
  }

  private stopAll(fade: number) {
    for (const id of this.beds.keys()) this.stopBed(id, fade);
    for (const voice of this.voices) this.retire(voice, fade);
    this.drift = undefined;
  }

  private retire(voice: Voice, fade: number) {
    const context = this.context!;
    if (!fade || context.state !== 'running') {
      voice.source.stop();
      this.release(voice);
      return;
    }
    if (voice.retiring) return;
    voice.retiring = true;
    const now = context.currentTime;
    const gain = voice.gain.gain;
    if (typeof gain.cancelAndHoldAtTime === 'function') gain.cancelAndHoldAtTime(now);
    else {
      const value = gain.value;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(value, now);
    }
    gain.linearRampToValueAtTime(0, now + fade);
    voice.source.stop(now + fade + .005);
  }

  private release(voice: Voice) {
    voice.source.onended = null;
    voice.source.disconnect();
    voice.gain.disconnect();
    voice.panner?.disconnect();
    this.voices.delete(voice);
    if (this.beds.get(voice.id) === voice) this.beds.delete(voice.id);
  }

  recordStream() {
    if (!this.context || !this.mixer || !this.unlocked || this.disposed) return;
    if (!this.recording) {
      this.recording = this.context.createMediaStreamDestination();
      this.mixer.output.connect(this.recording);
    }
    return this.recording.stream;
  }

  diagnostics() {
    let bytes = 0;
    let spatial = 0;
    for (const buffer of this.assets?.buffers.values() ?? []) bytes += buffer.length * buffer.numberOfChannels * 4;
    for (const voice of this.voices) if (voice.panner) spatial++;
    const music = this.beds.get('score') ?? this.beds.get('explore');
    const available = this.assets?.buffers.size ?? 0;
    return {
      context: this.context?.state ?? 'uninitialized', unlocked: this.unlocked, failure: this.failure,
      mode: this.mode, music: music?.id, musicTime: music && this.context ? playbackOffset(music.offset,
        this.context.currentTime - music.started, manifest[music.id].seconds, music.source.loop) : undefined,
      filmTime: this.timeline.time, driftMs: this.drift === undefined ? null : this.drift * 1000,
      maxDriftMs: this.maxDrift * 1000, corrections: this.corrections, active: this.voices.size, spatial,
      buffers: available, bytes, loading: this.assets?.loading ?? 0, failed: this.assets?.failed.size ?? 0,
      limited: this.limited, cues: Object.fromEntries(this.cueCounts), voices: Array.from(this.voices, voice => voice.id),
      effects: Object.fromEntries(this.effectCounts),
      buses: Object.fromEntries(buses.map(bus => [bus, this.settings[`${bus}Muted`] ? 0 : this.settings[`${bus}Volume`]])),
    };
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.unsubscribe();
    this.queued.length = 0;
    this.stopAll(0);
    this.assets?.dispose();
    this.mixer?.dispose();
    this.recording?.stream.getTracks().forEach(track => track.stop());
    this.context?.removeEventListener('statechange', this.onContextState);
    if (this.context && this.context.state !== 'closed') void this.context.close().catch(() => {});
  }
}
