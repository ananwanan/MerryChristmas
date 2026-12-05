import { execFileSync } from 'node:child_process';
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { preview } from 'vite';
import { fixedTime, openEvidence, requireHardware, seed, warmupSeconds } from './render-evidence-shared.mjs';

export async function validateHardware({ browser, errors, platform, headroom, stabilityOnly, practicalsOnly }) {
  const baseline = process.env.M6_BASELINE_DIST;
  if (!baseline && !stabilityOnly && !practicalsOnly) throw new Error('Set M6_BASELINE_DIST to the preserved M5 production build.');
  const sourceCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const seconds = Number(process.env.M6_SAMPLE_SECONDS ?? 30);
  const soakSeconds = Number(process.env.M6_SOAK_SECONDS ?? 300);
  if (!Number.isFinite(seconds) || seconds <= 0 || !Number.isFinite(soakSeconds) || soakSeconds < 300) {
    throw new Error('Invalid M6 sample duration. Soak must be at least 300 seconds.');
  }
  const snapshot = page => page.evaluate(() => {
    const { engine } = window.renderLab;
    const { gl, three, capabilities } = engine.renderer;
    const current = engine.scenes.current;
    return { renderer: capabilities, stats: engine.statistics.snapshot(), decorations: current.decorations?.statistics ?? null,
      drawingBuffer: [gl.drawingBufferWidth, gl.drawingBufferHeight], pose: engine.camera.state,
      programs: three.info.programs?.length, glError: gl.getError(), hdr: engine.pipeline.hdr };
  });
  const output = '.m6-results';
  await mkdir(output, { recursive: true });
  const checkpoint = output + '/hardware-' + Date.now() + '.jsonl';
  const sampleOnce = async (page, scenario) => {
    const { name, width = 1920, height = 1080, quality = 'High', settings = {}, camera = 'winter', orbit = false,
      gifts = false, duration = seconds } = scenario;
    await page.setViewportSize({ width, height });
    await page.waitForFunction(() => window.renderLab && document.querySelector('canvas').dataset.rendered);
    await page.evaluate(async ({ quality, settings, camera, orbit, seed, fixedTime }) => {
      const lab = window.renderLab;
      lab.capture(fixedTime);
      lab.settings({ quality, environmentSeed: 128305, lightingPreset: 'Winter Night', exposure: 1,
        decorationsEnabled: true, giftsEnabled: true, fairyLightsEnabled: true, practicalLightsEnabled: true, ...settings });
      await lab.treeOptions({ seed, snowCoverage: 0.41, crownProfile: 'Natural' });
      lab.camera(camera);
      lab.engine.camera.controls.autoRotate = orbit;
      lab.engine.camera.controls.autoRotateSpeed = 1.85;
      lab.engine.resume('capture');
    }, { quality, settings, camera, orbit, seed, fixedTime });
    requireHardware((await snapshot(page)).renderer);
    await page.waitForTimeout(warmupSeconds * 1000);
    await page.evaluate(() => window.renderLab.engine.statistics.beginSample());
    if (gifts) await page.evaluate(duration => {
      const id = window.renderLab.engine.scenes.current.decorations.heroGift.id;
      const started = performance.now();
      const handle = setInterval(() => {
        if (performance.now() - started > duration * 1000) clearInterval(handle);
        else window.renderLab.gift(id);
      }, 1300);
    }, duration);
    await page.waitForTimeout(duration * 1000);
    const timing = await page.evaluate(() => window.renderLab.engine.statistics.endSample());
    const state = await snapshot(page);
    if (!timing.samples || state.glError) throw new Error('Hardware sample failed: ' + name);
    console.log(name, { draws: timing.calls, fps: timing.fps, gpuMs: timing.gpuMs, samples: timing.samples });
    return { ...scenario, duration, warmupSeconds, width, height, quality, ...state, timing };
  };
  const sample = async (page, scenario) => {
    let result;
    try { result = await sampleOnce(page, scenario); }
    catch (error) {
      console.warn('Retrying ' + scenario.name + ': ' + error.message);
      await page.reload();
      result = await sampleOnce(page, scenario);
      result.retried = true;
    }
    await appendFile(checkpoint, JSON.stringify({ sourceCommit, ...result }) + '\n');
    return result;
  };
  const view = { width: 1280, height: 800 };
  const active = await openEvidence(browser, 'http://127.0.0.1:4186', errors, view, false, 'winter');
  const cases = [{ name: '1080p High' }, { name: '1440p High', width: 2560, height: 1440 },
    { name: '4K Ultra', width: 3840, height: 2160, quality: 'Ultra' }];
  const results = [];
  if (practicalsOnly) {
    for (const scenario of cases) for (const enabled of [false, true]) {
      results.push(await sample(active.page, { ...scenario, name: scenario.name + (enabled ? ' practicals on' : ' practicals off'),
        settings: { practicalLightsEnabled: enabled } }));
    }
  } else if (!stabilityOnly) {
    const baseServer = await preview({ build: { outDir: resolve(baseline) }, preview: { host: '127.0.0.1', port: 4196, strictPort: true } });
    try {
      const m5 = await openEvidence(browser, 'http://127.0.0.1:4196', errors, view, false, 'winter');
      await m5.page.bringToFront();
      for (const scenario of cases) results.push(await sample(m5.page, { ...scenario, name: 'M5 ' + scenario.name }));
      await m5.page.setViewportSize(view);
      await m5.page.evaluate(() => {
        const lab = window.renderLab;
        lab.settings({ quality: 'High' });
      });
      await m5.page.evaluate(async time => {
        await window.renderLab.ready();
        window.renderLab.camera('winter');
        window.renderLab.capture(time);
      }, fixedTime);
      await m5.page.locator('canvas').screenshot({ path: 'docs/screenshots/m6-m5-baseline.png' });
      await m5.context.close();
    } finally { await baseServer.close(); }

    await active.page.bringToFront();
    for (const scenario of cases) for (const enabled of [false, true]) {
      results.push(await sample(active.page, { ...scenario, name: 'M6 ' + scenario.name + (enabled ? ' on' : ' off'),
        settings: { decorationsEnabled: enabled } }));
    }
    if (!headroom) for (const scenario of [
      { name: 'Low portrait', quality: 'Low', width: 390, height: 844 },
      { name: 'Medium', quality: 'Medium' },
      { name: 'Ornament macro', camera: 'ornament' }, { name: 'Star close-up', camera: 'star-front' },
      { name: 'Fairy lights off', camera: 'lights', settings: { fairyLightsEnabled: false } },
      { name: 'Fairy lights on', camera: 'lights' },
      { name: 'Practicals off', settings: { practicalLightsEnabled: false } },
      { name: 'Practicals on' },
      { name: 'Gifts off', settings: { giftsEnabled: false } }, { name: 'Gifts on' },
      { name: 'Repeat gift animation', camera: 'open-gift', gifts: true },
    ]) results.push(await sample(active.page, scenario));
  }

  let stability = null;
  if (!headroom && !practicalsOnly) {
    results.push(await sample(active.page, { name: 'Sustained orbit', duration: soakSeconds, camera: 'decorated', orbit: true }));
    stability = await active.page.evaluate(async () => {
      const lab = window.renderLab, { engine } = lab, { gl, canvas, three } = engine.renderer;
      lab.capture(0);
      engine.camera.controls.autoRotate = false;
      const scene = () => engine.scenes.current;
      const state = () => ({ ...three.info.memory, programs: three.info.programs?.length,
        pickables: scene().decorations.statistics.pickables, signature: scene().decorations.layout.signature, glError: gl.getError() });
      const loops = [];
      for (let i = 0; i < 5; i++) {
        await lab.switchScene('tree');
        await lab.switchScene('winter');
        lab.settings({ decorationTheme: 'Golden Elegance', quality: 'Medium' });
        await lab.ready();
        await lab.treeOptions({ seed: 20261210 + i });
        lab.settings({ decorationTheme: 'Classic Christmas', quality: 'High' });
        await lab.ready();
        await lab.treeOptions({ seed: 20261204 });
        lab.capture(0);
        const gift = scene().decorations.heroGift.id;
        for (let j = 0; j < 4; j++) { lab.gift(gift); lab.capture((j + 1) * 1.4); }
        loops.push(state());
      }
      const extension = gl.getExtension('WEBGL_lose_context');
      if (!extension) throw new Error('WEBGL_lose_context unavailable');
      const gift = scene().decorations.heroGift.id;
      lab.gift(gift);
      lab.capture(9);
      const before = state(), camera = engine.camera.state;
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Context restore timed out')), 20000);
        canvas.addEventListener('webglcontextlost', () => setTimeout(() => extension.restoreContext(), 650), { once: true });
        canvas.addEventListener('webglcontextrestored', () => { clearTimeout(timeout); resolve(); }, { once: true });
        extension.loseContext();
      });
      lab.capture(9);
      const after = state();
      const restored = engine.camera.state;
      return { loops, before, after, posePreserved: ['position', 'target', 'quaternion'].every(field =>
        camera[field].every((value, i) => Math.abs(value - restored[field][i]) < 1e-5)),
        giftPreserved: scene().decorations.statistics.giftStates[gift] === 1 };
    });
    if (stability.before.signature !== stability.after.signature || !stability.giftPreserved || !stability.posePreserved ||
      stability.after.glError || stability.loops.some(loop => loop.glError || loop.pickables !== stability.before.pickables ||
        loop.geometries > stability.loops[0].geometries || loop.textures > stability.loops[0].textures)) {
      throw new Error('M6 resource stability check failed: ' + JSON.stringify(stability));
    }
  }
  const system = JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-Command',
    'Get-CimInstance Win32_VideoController | Select-Object Name,DriverVersion,CurrentRefreshRate,CurrentHorizontalResolution,CurrentVerticalResolution | ConvertTo-Json -Compress'], { encoding: 'utf8' }).trim());
  const path = 'docs/validation/m6-rtx4060ti.json';
  const previous = JSON.parse(await readFile(path, 'utf8').catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return '{}';
  }));
  const section = headroom ? 'headroom' : stabilityOnly ? 'stabilityOnly' : practicalsOnly ? 'practicalsOnly' : 'normal';
  if (errors.length) throw new Error(errors.join('\n'));
  await writeFile(path, JSON.stringify({ ...previous, [section]: {
    collectedAt: new Date().toISOString(), sourceCommit, platform, browser: browser.version(), system, seconds,
    measurement: headroom ? 'Uncapped engine draws per second, not display FPS' : 'Observed browser engine cadence with normal launch flags',
    baselineCommit: 'fd1194d5ab37c0e248fa8b1a62da8db8580466799adb78d727307d917431a33a', results, stability,
  } }, null, 2) + '\n');
  await active.context.close();
}
