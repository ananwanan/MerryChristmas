import { mkdir, writeFile } from 'node:fs/promises';
import { requireHardware } from './render-evidence-shared.mjs';

export async function validateM8(page, recoveryOnly = false) {
  const adapter = await page.evaluate(() => window.renderLab.engine.renderer.capabilities);
  requireHardware(adapter);
  await page.addStyleTag({ content: 'canvas { height:100%; mask-image:none }' });
  const results = [];
  await mkdir('output/m8', { recursive: true });
  if (recoveryOnly) {
    const recovery = await verifyRecovery(page);
    await writeFile('output/m8/hardware-recovery.json', JSON.stringify({ adapter, recovery }, null, 2));
    return;
  }
  const paths = await validatePaths(page);
  for (const scenario of [
    { name: 'Explore', size: [1920, 1080] },
    ...[['Arrival', 3], ['Ignition', 12], ['Needles', 25], ['Coco', 50], ['Gift', 68], ['Finale', 81]]
      .map(([name, time]) => ({ name, time, size: [1920, 1080] })),
    { name: '1440p High', time: 79, size: [2560, 1440] },
    { name: '4K Ultra', time: 79, size: [3840, 2160], quality: 'Ultra' },
    { name: 'Portrait Low on desktop GPU', time: 79, size: [393, 720], quality: 'Low' },
  ]) {
    await page.setViewportSize({ width: scenario.size[0], height: scenario.size[1] });
    await page.evaluate(async ({ time, quality }) => {
      const lab = window.renderLab;
      lab.settings({ quality: quality ?? 'High' });
      await lab.ready();
      if (time === undefined) { lab.capture(0); lab.engine.resume('capture'); }
      else { lab.film.capture(time); lab.film.play(); }
    }, scenario);
    await page.waitForTimeout(500);
    await page.evaluate(() => window.renderLab.engine.statistics.beginSample());
    await page.waitForTimeout(1800);
    const measured = await page.evaluate(() => {
      const { engine } = window.renderLab;
      const { gl } = engine.renderer;
      return { buffer: [gl.drawingBufferWidth, gl.drawingBufferHeight], stats: engine.statistics.endSample() };
    });
    if (!measured.stats.samples) throw new Error('Missing sample for ' + scenario.name);
    results.push({ ...scenario, ...measured });
    await writeFile('output/m8/hardware-partial.json', JSON.stringify({ adapter, results }, null, 2));
    console.log(scenario.name, measured.buffer, measured.stats.samples, measured.stats.fps, measured.stats.p95Ms);
  }
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.evaluate(async () => {
    const lab = window.renderLab;
    lab.settings({ quality: 'High' });
    await lab.ready();
    lab.film.capture(0);
    const timeline = lab.engine.film.timeline;
    const results = { loops: 0, resources: [] };
    window.m8Soak = results;
    const unsubscribe = timeline.onComplete(() => {
      results.loops++;
      const { memory } = lab.engine.renderer.three.info;
      results.resources.push({ ...memory });
      if (results.loops === 5) {
        timeline.loop = false;
        unsubscribe();
      }
    });
    timeline.loop = true;
    timeline.playbackRate = 16;
    lab.film.play();
  });
  await page.waitForFunction(() => window.m8Soak?.loops === 5, undefined, { timeout: 90_000 });
  const soak = await page.evaluate(() => window.m8Soak);
  const recovery = await verifyRecovery(page);
  await writeFile('output/m8/hardware.json', JSON.stringify({ adapter, paths, results, soak, recovery }, null, 2));
}

async function validatePaths(page) {
  const paths = [];
  for (const viewport of [{ width: 1280, height: 800 }, { width: 393, height: 720 }]) {
    await page.setViewportSize(viewport);
    const result = await page.evaluate(async () => {
      const lab = window.renderLab;
      const { engine } = lab;
      lab.film.capture(0);
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const { model, environment } = engine.scenes.current;
      const camera = engine.camera.camera;
      let terrain = Infinity;
      let crown = Infinity;
      for (let step = 0; step <= 900; step++) {
        engine.film.timeline.seek(step / 10);
        engine.film.sample(engine.camera, 0);
        const { x, y, z } = camera.position;
        terrain = Math.min(terrain, y - environment.layout.terrain.heightAt(x, z));
        crown = Math.min(crown, model.clearance(camera.position));
      }
      lab.capture(0);
      return { frames: 901, terrain, crown };
    });
    if (!(result.terrain > 0 && result.crown > 0)) throw new Error('Camera clearance did not pass: ' + JSON.stringify({ viewport, ...result }));
    paths.push({ viewport, ...result });
  }
  return paths;
}

async function verifyRecovery(page) {
  const recovery = await page.evaluate(async () => {
    const lab = window.renderLab;
    const { engine } = lab;
    lab.film.capture(54);
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const before = lab.film.state();
    const extension = engine.renderer.gl.getExtension('WEBGL_lose_context');
    if (!extension) return { status: 'Not Run: WEBGL_lose_context unavailable' };
    const canvas = engine.renderer.canvas;
    canvas.addEventListener('webglcontextlost', () => setTimeout(() => extension.restoreContext(), 400), { once: true });
    const restored = new Promise(resolve => canvas.addEventListener('webglcontextrestored', resolve, { once: true }));
    extension.loseContext();
    await restored;
    await lab.ready();
    return { status: 'Restored', before, after: lab.film.state() };
  });
  if (recovery.status === 'Restored' && JSON.stringify(recovery.before) !== JSON.stringify(recovery.after)) {
    throw new Error('Film camera or narrative state changed during WebGL restore');
  }
  return recovery;
}
