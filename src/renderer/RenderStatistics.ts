import type { Renderer } from './Renderer';

function mean(values: readonly number[]) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

function percentile(sorted: readonly number[], fraction: number) {
  return sorted[Math.ceil(sorted.length * fraction) - 1] ?? null;
}

interface CaptureWindow {
  intervals: number[];
  cpu: number[];
  gpu: number[];
  previous?: number;
}

export class RenderStatistics {
  private readonly intervals: number[] = [];
  private previous?: number;
  private cpu = 0;
  private gpu?: number;
  private pending?: WebGLQuery;
  private active = false;
  private capture?: CaptureWindow;
  private queryCapture?: CaptureWindow;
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
    if (this.capture) {
      const previous = this.capture.previous;
      if (previous !== undefined && now > previous) this.capture.intervals.push(now - previous);
      this.capture.previous = now;
    }
    const extension = this.extension;
    if (!extension) return;
    if (gl.getParameter(extension.GPU_DISJOINT_EXT)) {
      this.clearQuery();
      return;
    }
    if (this.pending && gl.getQueryParameter(this.pending, gl.QUERY_RESULT_AVAILABLE)) {
      this.gpu = Number(gl.getQueryParameter(this.pending, gl.QUERY_RESULT)) / 1e6;
      this.queryCapture?.gpu.push(this.gpu);
      gl.deleteQuery(this.pending);
      this.pending = undefined;
    }
    if (!this.pending) {
      this.pending = gl.createQuery() ?? undefined;
      if (this.pending) {
        this.queryCapture = this.capture;
        gl.beginQuery(extension.TIME_ELAPSED_EXT, this.pending);
        this.active = true;
      }
    }
  }

  end(now: number) {
    this.cpu = performance.now() - now;
    this.capture?.cpu.push(this.cpu);
    if (this.active && this.extension) {
      this.renderer.gl.endQuery(this.extension.TIME_ELAPSED_EXT);
      this.active = false;
    }
  }

  snapshot() {
    const { render, memory } = this.renderer.three.info;
    const sorted = [...this.intervals].sort((a, b) => a - b);
    const average = mean(sorted);
    return {
      fps: average ? 1000 / average : null,
      frameMs: average,
      p50Ms: percentile(sorted, 0.50),
      p95Ms: percentile(sorted, 0.95),
      p99Ms: percentile(sorted, 0.99),
      cpuMs: this.cpu, gpuMs: this.gpu ?? null,
      ...render, ...memory,
      width: this.renderer.width, height: this.renderer.height, dpr: this.renderer.pixelRatio,
    };
  }

  beginSample() { this.capture = { intervals: [], cpu: [], gpu: [] }; }

  endSample() {
    const capture = this.capture;
    this.capture = this.queryCapture = undefined;
    if (!capture) throw new Error('No frame sample is running');
    const intervals = capture.intervals.sort((a, b) => a - b);
    const frameMs = mean(intervals);
    const cpu = capture.cpu.sort((a, b) => a - b);
    const gpu = capture.gpu.sort((a, b) => a - b);
    const distribution = (sorted: readonly number[]) => ({
      p50Ms: percentile(sorted, 0.50), p95Ms: percentile(sorted, 0.95), p99Ms: percentile(sorted, 0.99),
    });
    return {
      ...this.snapshot(), samples: intervals.length, gpuSamples: capture.gpu.length,
      fps: frameMs && 1000 / frameMs, frameMs,
      ...distribution(intervals),
      maxFrameMs: intervals.at(-1) ?? 0,
      longFrameRatio: intervals.length ? intervals.filter(ms => ms > 50).length / intervals.length : 0,
      cpuMs: mean(cpu), gpuMs: mean(gpu),
      cpuPercentiles: distribution(cpu), gpuPercentiles: distribution(gpu),
    };
  }

  restore() {
    this.contextLost();
    this.resetTiming();
    this.extension = this.renderer.gl.getExtension('EXT_disjoint_timer_query_webgl2');
  }

  contextLost() {
    this.pending = this.queryCapture = undefined;
    this.active = false;
    this.gpu = undefined;
  }

  dispose() { this.clearQuery(); }

  private clearQuery() {
    if (this.pending) this.renderer.gl.deleteQuery(this.pending);
    this.active = false;
    this.pending = undefined;
    this.queryCapture = undefined;
    this.gpu = undefined;
  }
}
