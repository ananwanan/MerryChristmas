export class Time {
  deltaTime = 0;
  unscaledDelta = 0;
  elapsedTime = 0;
  frameIndex = 0;
  timeScale = 1;
  paused = true;
  private previous?: number;

  setPaused(paused: boolean) {
    this.paused = paused;
    this.previous = undefined;
    this.deltaTime = 0;
    this.unscaledDelta = 0;
  }

  seek(seconds: number) {
    this.elapsedTime = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
    this.previous = undefined;
    this.deltaTime = 0;
    this.unscaledDelta = 0;
  }

  tick(timestamp: number) {
    if (this.paused) return;
    const seconds = this.previous === undefined ? 0 : (timestamp - this.previous) / 1000;
    this.previous = timestamp;
    this.step(seconds);
  }

  step(seconds = 1 / 60) {
    this.unscaledDelta = Math.min(0.1, Math.max(0, seconds));
    this.deltaTime = this.unscaledDelta * this.timeScale;
    this.elapsedTime += this.deltaTime;
    this.frameIndex++;
  }
}
