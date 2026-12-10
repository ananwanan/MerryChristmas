import type { AudioBus } from './AudioSettings';

function asset(id: string, bus: AudioBus, seconds: number, gain: number, loop = false, spatial = false) {
  return { url: `audio/${id}.mp3`, mime: 'audio/mpeg', bus, seconds, gain, loop, spatial,
    license: 'assets/audio/LICENSES.md' };
}

export const manifest = {
  explore: asset('explore', 'music', 144, .45, true),
  score: asset('score', 'music', 90, .56),
  wind: asset('wind', 'ambience', 24, .18, true),
  forest: asset('forest', 'ambience', 31, .12, true),
  hearth: asset('hearth', 'spatial', 17, .24, true, true),
  lights: asset('lights', 'sfx', 2.35, .25),
  ribbon: asset('ribbon', 'sfx', 2.75, .25),
  star: asset('star', 'sfx', 3.4, .32),
  greeting: asset('greeting', 'sfx', 3.4, .24),
  'gift-open': asset('gift-open', 'sfx', 2.15, .30, false, true),
  'gift-close': asset('gift-close', 'sfx', .38, .24, false, true),
  coco: asset('coco', 'spatial', .78, .24, false, true),
  'coco-soft': asset('coco-soft', 'spatial', .65, .22, false, true),
  purr: asset('purr', 'spatial', 2.9, .23, false, true),
  ui: asset('ui', 'ui', .22, .14),
};
export type AssetId = keyof typeof manifest;

export class AudioAssets {
  readonly buffers = new Map<AssetId, AudioBuffer>();
  readonly failed = new Set<AssetId>();
  private readonly pending = new Map<AssetId, Promise<AudioBuffer | undefined>>();
  private readonly abort = new AbortController();

  constructor(private readonly context: AudioContext) {}

  get loading() { return this.pending.size; }
  loadingAsset(id: AssetId) { return this.pending.has(id) || this.failed.has(id); }

  load(id: AssetId) {
    if (this.abort.signal.aborted || this.failed.has(id) || this.buffers.has(id)) return Promise.resolve(this.buffers.get(id));
    const pending = this.pending.get(id);
    if (pending) return pending;
    const request = this.decode(id);
    this.pending.set(id, request);
    return request;
  }

  private async decode(id: AssetId) {
    try {
      const response = await fetch(manifest[id].url, { signal: this.abort.signal });
      if (!response.ok) throw new Error(`Audio request failed (${response.status})`);
      const bytes = await response.arrayBuffer();
      if (this.abort.signal.aborted) return;
      const buffer = await this.context.decodeAudioData(bytes);
      if (this.abort.signal.aborted) return;
      this.buffers.set(id, buffer);
      return buffer;
    } catch {
      if (!this.abort.signal.aborted) this.failed.add(id);
    } finally {
      this.pending.delete(id);
    }
  }

  retry() { this.failed.clear(); }

  dispose() {
    this.abort.abort();
    this.pending.clear();
    this.buffers.clear();
    this.failed.clear();
  }
}
