import type { Engine } from '../core/Engine';
import type { Settings } from '../settings/SettingsManager';

export class DebugPanel {
  private nextUpdate = 0;

  constructor(private readonly output: HTMLElement) {}

  update(engine: Engine, settings: Readonly<Settings>, force = false) {
    const now = performance.now();
    if (!settings.debug || (!force && now < this.nextUpdate)) return;
    this.nextUpdate = now + 400;
    const info = engine.statistics.snapshot();
    const number = (value: number | null, suffix = '') => value === null ? 'N/A' : value.toFixed(1) + suffix;
    const { capabilities } = engine.renderer;
    const effects = engine.pipeline.diagnostics;
    const audio = engine.audio.diagnostics();
    const rows = [
      ['Frame rate', number(info.fps, ' FPS')],
      ['Average / P95', number(info.frameMs, ' ms') + ' / ' + number(info.p95Ms, ' ms')],
      ['CPU / GPU', number(info.cpuMs, ' ms') + ' / ' + number(info.gpuMs, ' ms')],
      ['Draws / triangles', info.calls + ' / ' + info.triangles.toLocaleString('en-US')],
      ['Points / lines', info.points + ' / ' + info.lines],
      ['Geometry / textures', info.geometries + ' / ' + info.textures],
      ['Resolution / DPR', info.width + ' × ' + info.height + ' / ' + info.dpr.toFixed(2)],
      ['Pipeline', settings.quality + ' · ' + (engine.pipeline.hdr ? 'HDR' : 'Direct') +
        (effects.ao ? ' · AO' : '') + (effects.dof ? ' · DOF' : '') + (effects.bloom ? ' · Bloom' : '')],
      ['Lighting / environment', settings.lightingPreset + ' / ' + (engine.scenes.current?.scene.environment?.name || 'Direct lights')],
      ['Anti-aliasing / focus', effects.samples + ' samples / ' + (effects.dof ? effects.focusDistance.toFixed(2) + ' m' : 'off')],
      ['WebGL renderer', capabilities.gpu],
      ['Sound context / mode', audio.context + ' / ' + audio.mode],
      ['Sound voices / spatial', audio.active + ' / ' + audio.spatial],
      ['Sound buffers / decoded', audio.buffers + ' / ' + (audio.bytes / 1048576).toFixed(1) + ' MiB'],
      ['Film audio offset', number(audio.driftMs, ' ms')],
      ...(engine.scenes.current?.id !== 'lab' ? [[
        'Scene clock', engine.loop.time.paused ? 'Paused' : engine.loop.time.timeScale === 0 ? 'Reduced motion' : 'Running',
      ]] : []),
      ...(engine.scenes.current?.diagnostics?.() ?? []),
    ];
    this.output.replaceChildren(...rows.flatMap(([name, value]) => {
      const label = document.createElement('dt');
      label.textContent = name;
      const detail = document.createElement('dd');
      detail.textContent = value;
      return [label, detail];
    }));
  }
}
