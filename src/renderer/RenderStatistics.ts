import type { Renderer } from './Renderer';

export class RenderStatistics {
  private readonly intervals: number[] = [];
  private previous?: number;
  private cpu = 0;
  private gpu?: number;
  private pending?: WebGLQuery;
  private active = false;
  private extension: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;

  constructor(private readonly renderer: Renderer) {
    this.extension = renderer.gl.getExtension('EXT_disjoint_timer_query_webgl2');
  }

  resetTiming() { this.previous = undefined; this.intervals.length = 0; }

  begin(now: number) {
    const { gl, three } = this.renderer;
    three.info.reset();
    if (this.previous !== undefined && now > this.previous) {
      this.intervals.push(now - this.previous);
      if (this.intervals.length > 120) this.intervals.shift();
    }
    this.previous = now;
    const extension = this.extension;
    if (!extension) return;
    if (gl.getParameter(extension.GPU_DISJOINT_EXT)) {
      this.clearQuery();
      return;
    }
    if (this.pending && gl.getQueryParameter(this.pending, gl.QUERY_RESULT_AVAILABLE)) {
      this.gpu = Number(gl.getQueryParameter(this.pending, gl.QUERY_RESULT)) / 1e6;
      gl.deleteQuery(this.pending);
      this.pending = undefined;
    }
    if (!this.pending) {
      this.pending = gl.createQuery() ?? undefined;
      if (this.pending) {
        gl.beginQuery(extension.TIME_ELAPSED_EXT, this.pending);
        this.active = true;
      }
    }
  }

  end(now: number) {
    this.cpu = performance.now() - now;
    if (this.active && this.extension) {
      this.renderer.gl.endQuery(this.extension.TIME_ELAPSED_EXT);
      this.active = false;
    }
  }

  snapshot() {
    const { render, memory } = this.renderer.three.info;
    const sorted = [...this.intervals].sort((a, b) => a - b);
    const average = sorted.length ? sorted.reduce((sum, value) => sum + value, 0) / sorted.length : null;
    return {
      fps: average ? 1000 / average : null,
      frameMs: average,
      p95Ms: sorted[Math.ceil(sorted.length * 0.95) - 1] ?? null,
      cpuMs: this.cpu, gpuMs: this.gpu ?? null,
      ...render, ...memory,
      width: this.renderer.width, height: this.renderer.height, dpr: this.renderer.pixelRatio,
    };
  }

  restore() {
    this.clearQuery();
    this.resetTiming();
    this.extension = this.renderer.gl.getExtension('EXT_disjoint_timer_query_webgl2');
  }

  dispose() { this.clearQuery(); }

  private clearQuery() {
    if (this.pending) this.renderer.gl.deleteQuery(this.pending);
    this.active = false;
    this.pending = undefined;
    this.gpu = undefined;
  }
}
