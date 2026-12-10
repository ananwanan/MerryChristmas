export const chapters = [
  { time: 0, preview: 3, title: 'Winter Arrival' },
  { time: 10, preview: 18, title: 'The Christmas Tree Awakens' },
  { time: 24, preview: 26, title: 'A Thousand Little Lights' },
  { time: 36, preview: 45, title: 'The Golden Wish' },
  { time: 46, preview: 54, title: "Coco's Christmas" },
  { time: 66, preview: 73, title: 'A Little Surprise' },
  { time: 77, preview: 90, title: 'Together, Always' },
] as const;

export interface FilmCue {
  readonly id: string;
  readonly time: number;
  readonly type: 'marker';
  readonly parameters?: Readonly<Record<string, string | number | boolean>>;
  readonly repeat: 'per-loop';
  readonly seek: 'suppress';
  readonly lifecycle: 'forward';
}

export const markers: readonly FilmCue[] = [
  { id: 'film-start', time: 0 },
  { id: 'tree-ignition', time: 10 },
  { id: 'ribbon-awakening', time: 17 },
  { id: 'star-ignition', time: 38 },
  { id: 'coco-appearance', time: 46 },
  { id: 'gift-open', time: 67 },
  { id: 'greeting-reveal', time: 82 },
  { id: 'film-end', time: 90 },
].map(marker => ({ ...marker, type: 'marker', repeat: 'per-loop', seek: 'suppress', lifecycle: 'forward' }));

export class CinematicTimeline {
  readonly duration = 90;
  loop = false;
  private position = 0;
  private rate = 1;
  private revision = 0;
  private played = new Set<string>();
  private listeners = new Set<(cue: FilmCue) => void>();
  private status: 'stopped' | 'playing' | 'paused' | 'complete' = 'stopped';

  get time() { return this.position; }
  get progress() { return this.position / this.duration; }
  get state() { return this.status; }
  get transportRevision() { return this.revision; }
  get chapter() {
    let index = chapters.length - 1;
    while (chapters[index].time > this.position) index--;
    return chapters[index];
  }
  get playbackRate() { return this.rate; }
  set playbackRate(value: number) {
    if (!Number.isFinite(value) || value <= 0) return;
    const rate = Math.max(.1, Math.min(16, value));
    if (rate !== this.rate) this.revision++;
    this.rate = rate;
  }

  subscribe(listener: (cue: FilmCue) => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  onComplete(listener: () => void) {
    return this.subscribe(cue => { if (cue.id === 'film-end') listener(); });
  }

  play() {
    if (this.position === this.duration) return this.restart();
    this.status = 'playing';
    if (this.position === 0) this.emit(-1, 0);
  }
  pause() {
    if (this.status !== 'playing') return;
    this.status = 'paused';
    this.revision++;
  }
  stop() { this.status = 'stopped'; this.position = 0; this.played.clear(); this.revision++; }
  restart() { this.stop(); this.play(); }
  skip() { this.seek(chapters[1].time); }
  seek(value: number) {
    if (!Number.isFinite(value)) return;
    this.revision++;
    this.position = Math.max(0, Math.min(this.duration, value));
    if (this.status === 'complete' && this.position < this.duration) this.status = 'paused';
  }

  advance(delta: number) {
    if (this.status !== 'playing' || !Number.isFinite(delta) || delta <= 0) return;
    let remaining = Math.min(delta, 1) * this.rate;
    while (remaining > 0 && this.status === 'playing') {
      const previous = this.position;
      this.position = Math.min(this.position + remaining, this.duration);
      remaining -= this.position - previous;
      this.emit(previous, this.position);
      if (this.position !== this.duration) return;
      if (!this.loop) { this.status = 'complete'; return; }
      this.position = 0;
      this.revision++;
      this.played.clear();
      this.emit(-1, 0);
    }
  }

  private emit(previous: number, current: number) {
    for (const cue of markers) {
      if (cue.time <= previous || cue.time > current || this.played.has(cue.id)) continue;
      this.played.add(cue.id);
      for (const listener of this.listeners) listener(cue);
    }
  }
}
