import { execFileSync } from 'node:child_process';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { preview } from 'vite';
import { fixedTime, measure, openEvidence, requireHardware, seed, warmupSeconds, withEvidence } from './render-evidence-shared.mjs';

const flags = new Set(process.argv.slice(2));
const hardware = flags.has('--hardware');
const headroom = flags.has('--headroom');
const stabilityOnly = flags.has('--stability-only');
if ((headroom || stabilityOnly) && !hardware) throw new Error('Performance subsets require the hardware entry point');
if (headroom && stabilityOnly) throw new Error('Choose one performance subset');
const gpuArgs = headroom ? ['--disable-frame-rate-limit'] : [];
const useGpu = hardware || flags.has('--gpu-captures');
const output = '.m5-results';
const screenshots = flags.has('--draft') ? output + '/draft' : 'docs/screenshots';
const validation = 'docs/validation/m5-rtx4060ti.json';
const base = process.env.M5_BASELINE_DIST ?? '.m5-baseline-dist';
const port = Number(process.env.M5_PREVIEW_PORT ?? 4185);
const seconds = Number(process.env.M5_SAMPLE_SECONDS ?? 30);
const soakSeconds = Number(process.env.M5_SOAK_SECONDS ?? 300);
if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 300 ||
  !Number.isFinite(soakSeconds) || soakSeconds < 300 || soakSeconds > 3600) {
  throw new Error('Invalid M5 sampling duration');
}

const m4Head = '7de9eb11f5567153a22c023c03eb30dea333fe4d59b82fa126f516e0fc2b7c82';
const tiers = ['Low', 'Medium', 'High', 'Ultra'];
const signature = { lightingPreset: 'Winter Night', exposure: 1, postProcessing: true, depthOfField: false, debug: false };
const environmentSeed = 128305;
const cases = [
  { name: 'M5 environment off', camera: 'three-quarter', settings: { environmentEnabled: false } },
  { name: 'High 1080p' },
  { name: 'Low 1080p viewport', quality: 'Low' },
  { name: 'Medium 1080p', quality: 'Medium' },
  { name: 'Ultra 1080p', quality: 'Ultra' },
  { name: 'High 1440p', width: 2560, height: 1440 },
  { name: 'Ultra 4K', quality: 'Ultra', width: 3840, height: 2160 },
  { name: 'High 1080p orbit', orbit: true, camera: 'wide' },
  { name: 'Cottage detail', camera: 'cottage' },
  { name: 'Forest edge', camera: 'forest' },
  ...[
    ['Aurora', 'auroraEnabled', 'aurora'],
    ['Forest', 'forestEnabled', 'forest'],
    ['Smoke', 'chimneySmoke', 'chimney'],
  ].flatMap(([label, field, camera]) => [false, true].map(enabled => ({
    name: label + (enabled ? ' on' : ' off'), camera, settings: { [field]: enabled },
  }))),
];

const shots = [
  { name: 'overview' },
  ...tiers.map(quality => ({ name: quality.toLowerCase(), settings: { quality } })),
  { name: 'mobile', mobile: true, settings: { quality: 'Medium' } },
  { name: 'forest', camera: 'moon' },
  { name: 'forest-near', camera: 'forest' },
  { name: 'forest-lod', camera: 'forest', settings: { debug: true, forestLodDebug: true, forestBounds: true } },
  { name: 'cottage-front', camera: 'cottage' },
  { name: 'cottage-window', camera: 'window' },
  { name: 'cottage-roof-snow', camera: 'roof' },
  { name: 'chimney-smoke', camera: 'chimney', time: 5 },
  { name: 'snow-path', camera: 'path' },
  { name: 'terrain-detail', camera: 'terrain' },
  { name: 'snow-macro', camera: 'snow' },
  { name: 'moon', camera: 'moon', settings: { auroraEnabled: false } },
  { name: 'stars', camera: 'sky' },
  ...[true, false].flatMap(on => [
    { name: 'aurora-' + (on ? 'on' : 'off'), camera: 'aurora', settings: { auroraEnabled: on } },
    { name: 'fog-' + (on ? 'on' : 'off'), camera: 'wide', settings: { fogDensity: on ? 0.026 : 0 } },
  ]),
  { name: 'lighting-winter-night', camera: 'clearing' },
  { name: 'lighting-golden-christmas', camera: 'clearing', settings: { lightingPreset: 'Golden Christmas' } },
  { name: 'tree-only', camera: 'three-quarter', scene: 'tree' },
  { name: 'debug-panel', settings: { debug: true }, panel: true },
];

async function usingBaseline(browser, errors, run) {
  await stat(resolve(base, 'index.html'));
  const server = await preview({ build: { outDir: resolve(base) }, preview: {
    host: '127.0.0.1', port: port + 1, strictPort: true,
  } });
  try {
    const { page, context } = await openEvidence(browser, 'http://127.0.0.1:' + (port + 1),
      errors, { width: 1280, height: 720 }, false, 'tree');
    try { return await run(page); }
    finally { await context.close(); }
  } finally { await server.close(); }
}

async function state(page) {
  return page.evaluate(() => {
    const { engine } = window.renderLab, { gl, three } = engine.renderer, scene = engine.scenes.current;
    return {
      drawingBuffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
      programs: three.info.programs?.length ?? null,
      stats: engine.statistics.snapshot(), effects: engine.pipeline.diagnostics,
      lighting: scene.lighting.diagnostics(), environment: scene.environment?.statistics ?? null,
      particles: scene.particles.statistics, glError: gl.getError(), contextLost: gl.isContextLost(),
      pose: engine.camera.state,
    };
  });
}

async function setShot(page, shot, pose) {
  await page.evaluate(async ({ shot, pose, seed, signature, environmentSeed, fixedTime }) => {
    const lab = window.renderLab;
    if (lab.engine.scenes.current.id !== (shot.scene ?? 'winter')) await lab.switchScene(shot.scene ?? 'winter');
    const settings = {
      ...signature, quality: 'High', auroraEnabled: true, fogDensity: 0.026, forestLodDebug: false, forestBounds: false,
      environmentSeed, ...shot.settings,
    };
    lab.settings(settings);
    const snowCoverage = shot.snowCoverage ?? (shot.scene === 'tree' ? 0.24 : 0.41);
    await lab.treeOptions({ seed, crownProfile: 'Natural', snowCoverage });
    await lab.ready();
    lab.camera(shot.camera ?? 'winter');
    if (pose) lab.engine.camera.restore(pose);
    lab.capture(shot.time ?? fixedTime);
    const panel = document.querySelector('#lab-panel');
    panel.open = Boolean(shot.panel);
    if (panel.open) document.querySelector('[data-environment-settings]').scrollIntoView({ block: 'nearest' });
  }, { shot, pose, seed, signature, environmentSeed, fixedTime });
  const result = await state(page);
  if (result.glError || result.contextLost) throw new Error('WebGL error in ' + shot.name + ': ' + result.glError);
  return result;
}

function python(script, ...args) {
  execFileSync(process.env.M5_PYTHON ?? 'python', ['-c', script, ...args], { stdio: 'inherit' });
}

async function captureOrbit(page) {
  await page.addStyleTag({ content: 'main > header, main > .toolbar { visibility: hidden }' });
  const frames = output + '/orbit';
  await mkdir(frames, { recursive: true });
  await page.setViewportSize({ width: 768, height: 432 });
  await setShot(page, { name: 'orbit', camera: 'winter' });
  const poseFrames = [];
  for (let index = 0; index < 72; index++) {
    poseFrames.push(await page.evaluate(({ index, fixedTime }) => {
      const lab = window.renderLab, { camera } = lab.engine;
      const initial = camera.state;
      const phase = index / 72 * Math.PI * 2;
      const target = [1.0, 2.36 + Math.sin(phase * 2) * 0.26, -1.3];
      const angle = phase - 0.38;
      const radius = 13.9 + Math.sin(phase - 0.25) * 1.2;
      const openClearing = Math.max(0, Math.min(1, (Math.cos(angle) - 0.845) / 0.132));
      const lift = 1 - openClearing ** 2 * (3 - 2 * openClearing);
      const position = [target[0] + Math.sin(angle) * radius, 2.95 + lift * 7.7, target[2] + Math.cos(angle) * radius];
      camera.restore({ ...initial, target, position });
      lab.capture(fixedTime + index / 12);
      return camera.state;
    }, { index, fixedTime }));
    await page.screenshot({ path: frames + '/' + String(index).padStart(3, '0') + '.png' });
  }
  python(`from PIL import Image
from pathlib import Path
import sys
frames = [Image.open(p).convert("RGB") for p in sorted(Path(sys.argv[1]).glob("*.png"))]
frames[0].save(sys.argv[2], format="WEBP", save_all=True, append_images=frames[1:], duration=83, loop=0, quality=82, method=5)`,
  frames, screenshots + '/m5-environment-orbit.webp');
  return { frames: poseFrames, fps: 12 };
}

async function captureShots({ browser, open, errors }) {
  await mkdir(screenshots, { recursive: true });
  const view = { width: 1280, height: 720 };
  const { page, context } = await open(view, false, 'winter');
  const results = [];
  try {
    for (const shot of shots) {
      const mobile = shot.mobile ? await open({ width: 430, height: 860 }, true, 'winter') : undefined;
      const active = mobile?.page ?? page;
      const file = screenshots + '/m5-' + shot.name + '.png';
      try {
        if (shot.name === 'overview') {
          await active.addStyleTag({ content: 'main > header, main > .toolbar { visibility: hidden }' });
        }
        const result = await setShot(active, shot);
        if (shot.name === 'low') {
          await active.addStyleTag({ content: 'main > header, main > .toolbar { visibility: visible }' });
        }
        await active.screenshot({ path: file, scale: 'css', timeout: 60_000 });
        results.push({ ...shot, file, ...result });
      } finally { await mobile?.context.close(); }
    }
    const match = await setShot(page, { name: 'M5 comparison', camera: 'wide', snowCoverage: 0.24 });
    await page.addStyleTag({ content: 'main > header, main > .toolbar { visibility: hidden }' });
    const after = output + '/m5-matched.png', before = output + '/m4-matched.png';
    await page.screenshot({ path: after });
    const baseline = await usingBaseline(browser, errors, async old => {
      await old.addStyleTag({ content: 'main > header, main > .toolbar { visibility: hidden }' });
      const data = await setShot(old, { name: 'M4 comparison', scene: 'tree', camera: 'three-quarter', snowCoverage: 0.24 }, match.pose);
      await old.screenshot({ path: before });
      return data;
    });
    if (JSON.stringify(baseline.drawingBuffer) !== JSON.stringify(match.drawingBuffer) ||
        match.pose.position.some((value, i) => Math.abs(value - baseline.pose.position[i]) > 1e-6) ||
        match.pose.target.some((value, i) => Math.abs(value - baseline.pose.target[i]) > 1e-6)) {
      throw new Error('M4 and M5 comparison pose or resolution differs');
    }
    const comparison = screenshots + '/m5-m4-comparison.png';
    python(`from PIL import Image, ImageDraw
import sys
views = [Image.open(path).convert("RGB") for path in sys.argv[1:3]]
w, h = views[0].size
out = Image.new("RGB", (w * 2, h + 32), "#141e2f")
for i, (frame, title) in enumerate(zip(views, ("M4  /  Merged dev", "M5  /  Winter environment"))):
    out.paste(frame, (i * w, 32))
    ImageDraw.Draw(out).text((i * w + 12, 10), title, fill="#e2e8f4")
out.save(sys.argv[3])`, before, after, comparison);

    return { shots: results, comparison: { file: comparison, baseline, match }, orbit: await captureOrbit(page) };
  } finally { await context.close(); }
}

async function performanceCase(page, scenario) {
  const camera = scenario.camera ?? 'winter';
  const result = await measure(page, { ...scenario, camera }, seconds, {
    ...signature, environmentSeed, environmentEnabled: true, auroraEnabled: true, forestEnabled: true, chimneySmoke: true,
  });
  const details = await state(page);
  if (!result.stats.gpuSamples || details.glError || details.contextLost || details.particles.drawCalls !== 5) {
    throw new Error('Invalid GPU sample: ' + JSON.stringify({ result, details }));
  }
  console.log(scenario.name + ' | ' + result.drawingBuffer.join('脳') + ' | ' + result.stats.fps.toFixed(1) +
    ' FPS | ' + result.stats.gpuMs.toFixed(3) + ' ms GPU | P95 ' + result.stats.p95Ms.toFixed(2) + ' ms');
  return { ...result, registrations: { geometries: details.stats.geometries, textures: details.stats.textures, programs: details.programs },
    environment: details.environment, particles: details.particles, glError: details.glError };
}

async function stabilization(page) {
  return page.evaluate(async ({ fixedTime, environmentSeed, tiers }) => {
    const lab = window.renderLab, { renderer } = lab.engine, { gl, canvas, three } = renderer;
    const counts = () => {
      lab.capture(fixedTime);
      const scene = lab.engine.scenes.current;
      const error = gl.getError();
      if (error || gl.isContextLost() || !canvas.dataset.rendered || scene.particles.statistics.drawCalls !== 5) {
        throw new Error('Invalid frame during resource cycling: ' + error);
      }
      return { ...three.info.memory, programs: three.info.programs.length, signature: scene.environment.statistics.signature,
        pose: lab.engine.camera.state };
    };
    const snapshots = [];
    for (let cycle = 0; cycle < 5; cycle++) {
      for (const quality of tiers) {
        lab.settings({ quality, environmentSeed: environmentSeed + cycle + 1, forestEnabled: cycle % 2 === 1, cottageEnabled: false });
        await lab.ready();
      }
      await lab.switchScene('lab');
      lab.settings({ quality: 'High', environmentSeed, forestEnabled: true, cottageEnabled: true, environmentEnabled: false });
      await lab.switchScene('winter');
      lab.settings({ environmentEnabled: true });
      lab.camera('winter');
      snapshots.push(counts());
    }
    const warm = () => {
      for (const camera of ['winter', 'wide', 'forest', 'cottage', 'chimney', 'snow', 'aurora', 'winter']) lab.camera(camera);
      const registration = counts();
      const rgba = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
      gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
      if (gl.getError()) throw new Error('Recovery pixel capture failed');
      return { registration, rgba };
    };
    const before = warm();
    const extension = gl.getExtension('WEBGL_lose_context');
    if (!extension) throw new Error('WEBGL_lose_context is required for recovery sampling');
    await new Promise((done, reject) => {
      const timeout = setTimeout(() => reject(new Error('Context restoration timed out')), 20000);
      canvas.addEventListener('webglcontextlost', () => setTimeout(() => extension.restoreContext(), 600), { once: true });
      canvas.addEventListener('webglcontextrestored', () => { clearTimeout(timeout); done(); }, { once: true });
      extension.loseContext();
    });
    const restored = counts();
    const after = warm();
    let changed = 0, totalDifference = 0;
    for (let i = 0; i < before.rgba.length; i += 4) {
      const distance = Math.abs(before.rgba[i] - after.rgba[i]) + Math.abs(before.rgba[i + 1] - after.rgba[i + 1]) +
        Math.abs(before.rgba[i + 2] - after.rgba[i + 2]);
      totalDifference += distance;
      if (distance > 6) changed++;
    }
    return { snapshots, restored, beforeWarm: before.registration, afterWarm: after.registration,
      pixels: { changed, totalDifference, total: before.rgba.length / 4 } };
  }, { fixedTime, environmentSeed, tiers });
}

function acceptance(report) {
  const { snapshots, restored, beforeWarm, afterWarm, pixels } = report.stability;
  const reference = snapshots.at(-1);
  const stableCycles = snapshots.every(s => s.geometries === reference.geometries && s.textures === reference.textures &&
    s.programs === reference.programs && s.signature === reference.signature);
  const pose = (a, b) => a.every((value, i) => Math.abs(value - b[i]) < 1e-6);
  const stableRestore = restored.signature === reference.signature && afterWarm.signature === beforeWarm.signature &&
    afterWarm.geometries <= beforeWarm.geometries && afterWarm.textures === beforeWarm.textures &&
    afterWarm.programs <= beforeWarm.programs && pose(beforeWarm.pose.position, afterWarm.pose.position) &&
    pose(beforeWarm.pose.target, afterWarm.pose.target) && pixels.changed <= pixels.total * 0.002;
  const [warmed, ...subsequent] = report.soak.slices;
  const soakStable = subsequent.every(s => s.stats.geometries === warmed.stats.geometries &&
    s.stats.textures === warmed.stats.textures && s.programs === warmed.programs);
  report.acceptance = { stableCycles, stableRestore, soakStable };
  report.status = stableCycles && stableRestore && soakStable && !report.errors.length ? 'Hardware Verified' : 'Hardware checks require review';
}

async function readMatchingRun(gpu, sourceCommit) {
  const full = JSON.parse(await readFile(validation, 'utf8'));
  const sourceTree = commit => execFileSync('git', ['rev-parse', commit + ':src'], { encoding: 'utf8' }).trim();
  if (full.renderer.gpu !== gpu || sourceTree(full.sourceCommit) !== sourceTree(sourceCommit)) {
    throw new Error('The follow-up must match the adapter and rendering source of the full hardware run');
  }
  return full;
}

async function soak(page) {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await setShot(page, { name: 'soak', camera: 'wide', snowCoverage: 0.24 });
  await page.evaluate(() => {
    const lab = window.renderLab, engine = lab.engine;
    engine.camera.controls.autoRotate = true;
    engine.camera.controls.autoRotateSpeed = 1.4;
    engine.resume('capture');
  });
  await page.waitForTimeout(warmupSeconds * 1000);
  const slices = [];
  for (let i = 0; i < 5; i++) {
    await page.evaluate(() => window.renderLab.engine.statistics.beginSample());
    await page.waitForTimeout(soakSeconds * 200);
    const timer = await page.evaluate(() => window.renderLab.engine.statistics.endSample());
    const snapshot = await state(page);
    if (!timer.gpuSamples || snapshot.glError || snapshot.contextLost) throw new Error('Invalid soak window');
    slices.push({ ...snapshot, timer });
    console.log('Soak ' + (i + 1) + '/5 | ' + timer.fps.toFixed(1) + ' FPS | ' + timer.gpuMs.toFixed(3) + ' ms GPU');
  }
  await page.evaluate(() => {
    const lab = window.renderLab;
    lab.engine.camera.controls.autoRotate = false;
    lab.capture(1.25);
  });
  return { seconds: soakSeconds, slices };
}

await mkdir(output, { recursive: true });
await withEvidence({ port, gpu: useGpu, gpuArgs, run: async (session) => {
  if (!hardware) {
    if (flags.has('--orbit-only')) {
      await mkdir(screenshots, { recursive: true });
      const { page, context } = await session.open({ width: 768, height: 432 }, false, 'winter');
      try {
        const orbit = await captureOrbit(page);
        await writeFile(output + '/orbit.json', JSON.stringify(orbit, null, 2) + '\n');
      } finally { await context.close(); }
      return;
    }
    const captures = await captureShots(session);
    await writeFile(output + '/captures.json', JSON.stringify(captures, null, 2) + '\n');
    return;
  }

  const { open, browser, errors, platform } = session;
  const { page, context } = await open({ width: 1920, height: 1080 }, false, 'winter');
  try {
    const renderer = await page.evaluate(() => window.renderLab.engine.renderer.capabilities);
    requireHardware(renderer);
    const driver = process.env.M5_DRIVER ?? null;
    const sourceCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    const refreshHz = process.env.M5_DISPLAY_HZ ? Number(process.env.M5_DISPLAY_HZ) : null;
    const report = { renderer, browser: browser.version(), platform, driver, gpuArgs, warmupSeconds, sampleSeconds: seconds,
      baselineCommit: m4Head, sourceCommit, displayRefreshHz: refreshHz, fixedTime, seed, environmentSeed, cases: [], errors };
    const save = (path = output + '/hardware.progress.json') => writeFile(path, JSON.stringify(report, null, 2) + '\n');
    if (stabilityOnly) {
      await page.setViewportSize({ width: 960, height: 540 });
      const full = await readMatchingRun(renderer.gpu, sourceCommit);
      full.initialStability ??= { acceptance: full.acceptance, measurements: full.stability };
      full.stability = await stabilization(page);
      full.errors = [...full.errors, ...errors];
      acceptance(full);
      const json = JSON.stringify(full, null, 2) + '\n';
      await writeFile(output + '/hardware.recovery.json', json);
      if (!flags.has('--draft')) await writeFile(validation, json);
      console.log('Recovery | ' + JSON.stringify({ status: full.status, ...full.acceptance, pixels: full.stability.pixels }));
      if (full.status !== 'Hardware Verified') throw new Error(full.status);
      return;
    }
    report.cases.push(await usingBaseline(browser, errors, old => performanceCase(old, { name: 'M4 merged baseline', camera: 'three-quarter' })));
    const selected = headroom
      ? cases.filter(({ name }) => ['M5 environment off', 'High 1080p', 'High 1440p', 'Ultra 4K'].includes(name))
      : cases;
    for (const scenario of selected) {
      report.cases.push(await performanceCase(page, scenario));
      if (!headroom) await save();
    }
    if (headroom) {
      report.status = 'Unpaced compositor sample';
      await save(output + '/hardware.headroom.json');
      if (errors.length) throw new Error(errors.join('\n'));
      if (!flags.has('--draft')) {
        const full = await readMatchingRun(renderer.gpu, sourceCommit);
        full.headroom = report;
        await writeFile(validation, JSON.stringify(full, null, 2) + '\n');
      }
      return;
    }
    if (flags.has('--samples-only')) {
      report.status = 'Performance cases only';
      await save(output + '/hardware.samples.json');
      return;
    }
    report.soak = await soak(page);
    await save();
    await page.setViewportSize({ width: 960, height: 540 });
    report.stability = await stabilization(page);
    acceptance(report);
    await save(output + '/hardware.json');
    if (errors.length) throw new Error(errors.join('\n'));
    const target = /RTX 4060 Ti/i.test(renderer.gpu) && !flags.has('--draft') && seconds >= 30;
    if (target) await save(validation);
    if (report.status !== 'Hardware Verified') throw new Error(report.status);
  } finally { await context.close(); }
}});
