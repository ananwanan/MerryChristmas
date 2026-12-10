import { mkdir, writeFile } from 'node:fs/promises';
import { preview } from 'vite';
import { withEvidence, requireHardware } from './render-evidence-shared.mjs';

const output = 'output/m9';
const port = Number(process.env.M9_PERF_PORT ?? 4206);
const seconds = Number(process.env.M9_PERF_SECONDS ?? 8);
const soakSeconds = Number(process.env.M9_SOAK_SECONDS ?? 1800);
const baselineDist = process.env.M9_BASELINE_DIST;
const widths = process.env.M9_WIDTHS?.split(',').map(Number);
const reportName = process.env.M9_PERF_REPORT ?? 'performance-comparison.json';
const resolutions = [[1920, 1080, 'High'], [2560, 1440, 'High'], [3840, 2160, 'Ultra']]
  .filter(([width]) => !widths || widths.includes(width));
if (!resolutions.length) throw new Error('No supported M9 performance widths selected');
await mkdir(output, { recursive: true });
const baseline = baselineDist && await preview({ build: { outDir: baselineDist },
  preview: { host: '127.0.0.1', port: port + 1, strictPort: true } });
try {
  await withEvidence({ port, gpu: true, gpuArgs: [
    '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling',
    '--disable-features=CalculateNativeWinOcclusion',
  ], async run({ browser, platform }) {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const measurements = [];
    let soak;
    let stability;
    const flush = () => writeFile(output + '/' + reportName, JSON.stringify({
      platform, seconds, baselineDist: baselineDist ?? null, measurements, soak, stability, errors,
    }, null, 2) + '\n');

    for (const [width, height, quality] of resolutions) {
      for (const [project, mode, state] of [
        ...(baseline ? [['M8', 'explore', 'silent'], ['M8', 'film', 'silent']] : []),
        ['M9', 'explore', 'silent'], ['M9', 'explore', 'music'], ['M9', 'explore', 'full'],
        ['M9', 'film', 'music'], ['M9', 'film', 'full'],
      ]) {
        await page.setViewportSize({ width, height });
        await page.goto(`http://127.0.0.1:${project === 'M8' ? port + 1 : port}/?capture&captureAudio&scene=winter&quality=${quality}`);
        await page.bringToFront();
        await page.waitForFunction(() => window.renderLab && document.querySelector('canvas').dataset.rendered, undefined,
          { timeout: 55_000, polling: 100 });
        await page.evaluate(async () => {
          await window.renderLab.ready();
          document.querySelector('canvas').style.cssText = 'height:100%;mask-image:none';
        });
        if (state !== 'silent') {
          await page.locator('#audio-panel summary').click();
          await page.getByRole('button', { name: 'Enable Sound' }).click();
          await page.locator('#audio-panel summary').click();
          await page.waitForFunction(() => window.renderLab.engine.audio.diagnostics().unlocked);
          if (state === 'music') await page.evaluate(() => window.renderLab.settings({
            ambienceMuted: true, spatialMuted: true, sfxMuted: true,
          }));
        }
        const renderer = await page.evaluate(() => window.renderLab.engine.renderer.capabilities);
        requireHardware(renderer);
        if (!renderer.gpu.includes('4060 Ti')) throw new Error('Unexpected adapter ' + renderer.gpu);
        await page.evaluate(mode => {
          const lab = window.renderLab;
          if (mode === 'film') { lab.film.capture(8); lab.film.play(); }
          else { lab.capture(0); lab.camera('clearing'); lab.engine.resume('capture'); }
        }, mode);
        await page.waitForTimeout(1500);
        await page.evaluate(() => window.renderLab.engine.statistics.beginSample());
        await page.waitForTimeout(1000 * seconds);
        const result = await page.evaluate(() => {
          const { engine } = window.renderLab;
          const gl = engine.renderer.gl;
          return { gpu: engine.renderer.capabilities.gpu, drawingBuffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
            stats: engine.statistics.endSample(), audio: engine.audio?.diagnostics() };
        });
        measurements.push({ project, mode, state, requested: [width, height], quality, ...result });
        console.log(project, mode, state, width, result.drawingBuffer, result.stats.fps, result.stats.p95Ms);
        await flush();
      }
    }

    stability = await page.evaluate(async () => {
      const lab = window.renderLab, engine = lab.engine;
      const timeline = engine.film.timeline;
      const settle = () => new Promise(resolve => setTimeout(resolve, 500));
      const figures = () => { const { active, spatial, buffers, bytes, failed, limited } = engine.audio.diagnostics();
        return { active, spatial, buffers, bytes, failed, limited }; };
      lab.film.play();
      for (let i = 0; i < 20; i++) {
        lab.film.pause();
        lab.film.play();
        lab.film.seek(i * 2.7);
        engine.requestRender();
      }
      await settle();
      const transport = figures();
      for (let i = 0; i < 20; i++) {
        lab.camera('clearing');
        engine.requestRender();
        lab.film.play();
      }
      await settle();
      const modes = figures();
      lab.camera('coco-overview');
      for (let i = 0; i < 20; i++) lab.gift('gift-2');
      await settle();
      const gifts = figures();
      const extension = engine.renderer.gl.getExtension('WEBGL_lose_context');
      let recovery;
      if (extension) {
        const canvas = engine.renderer.canvas;
        const lost = new Promise(resolve => canvas.addEventListener('webglcontextlost', resolve, { once: true }));
        const restored = new Promise(resolve => canvas.addEventListener('webglcontextrestored', resolve, { once: true }));
        extension.loseContext();
        await lost;
        await settle();
        const during = figures();
        extension.restoreContext();
        await restored;
        await lab.ready();
        await settle();
        recovery = { during, after: figures() };
      }
      for (let i = 0; i < 3; i++) {
        await lab.switchScene('lab');
        await lab.switchScene('winter');
        await lab.ready();
      }
      await settle();
      const scenes = figures();
      return { transport, modes, gifts, recovery, scenes };
    });
    await flush();
    if (soakSeconds > 0) {
      await page.setViewportSize({ width: 1920, height: 1080 });
      await page.evaluate(async () => {
        const lab = window.renderLab;
        lab.settings({ quality: 'High' });
        await lab.ready();
        lab.film.capture(0);
        lab.engine.film.timeline.loop = true;
        lab.engine.film.timeline.playbackRate = 1;
        lab.film.play();
      });
      soak = { requestedSeconds: soakSeconds, observations: [] };
      const start = Date.now();
      while ((Date.now() - start) / 1000 < soakSeconds) {
        const remaining = soakSeconds - (Date.now() - start) / 1000;
        await page.evaluate(() => window.renderLab.engine.statistics.beginSample());
        await page.waitForTimeout(1000 * Math.min(remaining, 30));
        soak.observations.push(await page.evaluate(() => {
          const { engine } = window.renderLab;
          return { stats: engine.statistics.endSample(), audio: engine.audio.diagnostics(),
            memory: { ...engine.renderer.three.info.memory } };
        }));
        soak.elapsedSeconds = (Date.now() - start) / 1000;
        await flush();
      }
    }
    stability.remount = await page.evaluate(async () => {
      const audio = window.renderLab.engine.audio;
      window.renderLab.remount();
      for (let i = 0; i < 100 && audio.diagnostics().context !== 'closed'; i++) {
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      return { old: audio.diagnostics(), fresh: window.renderLab.engine.audio.diagnostics() };
    });
    await flush();
    if (errors.length) throw new Error(errors.join('\n'));
    await page.close();
  }});
} finally {
  if (baseline) await baseline.close();
}
