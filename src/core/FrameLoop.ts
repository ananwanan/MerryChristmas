import { Time } from './Time';

export class FrameLoop {
  readonly time = new Time();
  private request?: number;
  private started = false;
  private disposed = false;
  private readonly pauses = new Set<string>();

  constructor(private readonly frame: (time: Time) => void) {}

  start() {
    if (this.started || this.disposed) return;
    this.started = true;
    this.sync();
  }

  stop() {
    this.started = false;
    this.sync();
  }

  pause(reason = 'user') {
    this.pauses.add(reason);
    this.sync();
  }

  resume(reason = 'user') {
    this.pauses.delete(reason);
    this.sync();
  }

  step() {
    if (this.disposed || !this.time.paused) return;
    this.time.step();
    this.frame(this.time);
  }

  dispose() {
    this.disposed = true;
    this.stop();
  }

  private sync() {
    const paused = !this.started || this.pauses.size > 0;
    if (paused === this.time.paused) return;
    this.time.setPaused(paused);
    if (paused) {
      if (this.request !== undefined) cancelAnimationFrame(this.request);
      this.request = undefined;
    } else {
      this.request = requestAnimationFrame(this.tick);
    }
  }

  private readonly tick = (timestamp: number) => {
    this.request = undefined;
    this.time.tick(timestamp);
    this.frame(this.time);
    if (!this.time.paused && this.request === undefined) {
      this.request = requestAnimationFrame(this.tick);
    }
  };
}
