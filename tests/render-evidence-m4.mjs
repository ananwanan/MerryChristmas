import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { preview } from 'vite';
import { fixedTime, measure, openEvidence, requireHardware, seed, warmupSeconds, withEvidence } from './render-evidence-shared.mjs';

import { effectCosts } from './render-effect-costs.mjs';

const flags = new Set(process.argv.slice(2));
const hardware = flags.has('--hardware');
const gpu = hardware || flags.has('--gpu-captures');
const seconds = Number(process.env.M4_SAMPLE_SECONDS ?? 30);
const soakSeconds = Number(process.env.M4_SOAK_SECONDS ?? 300);
if (!(seconds > 0 && seconds <= 300) || !(soakSeconds >= 300 && soakSeconds <= 3600)) {
  throw new Error('Invalid M4 measurement duration');
}

const port = Number(process.env.M4_PREVIEW_PORT ?? 4184);
const baselineDist = process.env.M4_BASELINE_DIST;
const output = '.m4-results';
const shotsDir = flags.has('--draft') ? output + '/draft' : 'docs/screenshots';
const tiers = ['Low', 'Medium', 'High', 'Ultra'];
const settings = {
  lightingPreset: 'Winter Night', ambientOcclusion: true, depthOfField: false, autoFocus: true, bloom: true,
  foliageTransmission: true, shadows: true, colorGrading: true, antialiasing: true,
};
const ribbonOnly = { snowEnabled: false, sparklesEnabled: false };
const snowOnly = { magicRibbonEnabled: false, sparklesEnabled: false };
const sparklesOnly = { magicRibbonEnabled: false, snowEnabled: false };
const hardwareSettings = { ...settings, particlesEnabled: true, sparklesEnabled: true, magicRibbonEnabled: true,
  snowEnabled: true, snowDensity: 0.85, windStrength: 0.55, particleSpeed: 1 };
const lens = { aperture: 0.47, maxBlur: 18 };
const paired = [
  { name: 'High 1080p' },
  { name: 'High 1440p', width: 2560, height: 1440 },
  { name: 'Ultra 4K', quality: 'Ultra', width: 3840, height: 2160 },
];
const scenarios = [
  ...paired.flatMap((scenario) => [
    { ...scenario, name: scenario.name + ' • particles off', settings: { particlesEnabled: false } },
    scenario,
  ]),
  ...['Low', 'Medium', 'Ultra'].map((quality) => ({ name: quality + ' 1080p', quality })),
  { name: 'High 1080p orbit', orbit: true },
  { name: 'High 1080p needle macro', camera: 'macro' },
  { name: 'High 1080p heavy snow', settings: { snowDensity: 1, windStrength: 1.55 } },
  { name: 'Ultra 1080p all effects', quality: 'Ultra', camera: 'macro', settings: { ...lens, depthOfField: true } },
  { name: 'High 1080p ribbon only', settings: ribbonOnly },
  { name: 'High 1080p snow only', settings: snowOnly },
  { name: 'High 1080p sparkles only', settings: sparklesOnly },
];

const shots = [
  { name: 'tree-front', camera: 'front' },
  { name: 'tree-back', camera: 'back' },
  { name: 'tree-three-quarter' },
  { name: 'tree-top', camera: 'top' },
  { name: 'tree-low-angle', lowAngle: true },
  { name: 'needle-macro', camera: 'macro' },
  { name: 'ribbon-detail', ribbon: 0.29, settings: ribbonOnly },
  { name: 'ribbon-trail', ribbon: 0.43, time: 4.75, settings: ribbonOnly },
  { name: 'sparkles', camera: 'top', settings: sparklesOnly, time: 3.25 },
  ...['near', 'mid', 'far'].map((layer) => ({ name: 'snow-' + layer, layer, time: layer === 'near' ? 2.75 : undefined, settings: snowOnly })),
  { name: 'particles-off', settings: { particlesEnabled: false } },
  { name: 'particles-on' },
  { name: 'bloom-off', settings: { bloom: false } },
  { name: 'bloom-on' },
  { name: 'dof-off', camera: 'branch', settings: lens },
  { name: 'dof-on', camera: 'branch', settings: { ...lens, depthOfField: true } },
  ...tiers.map((quality) => ({ name: quality.toLowerCase(), settings: { quality } })),
  { name: 'mobile', mobile: true, settings: { quality: 'Medium' } },
  { name: 'debug-panel', settings: { debug: true, particleView: 'volumes' } },
  { name: 'orbit-late', orbit: true, time: 12.75 },
];

const shotDefaults = {
  quality: 'High', exposure: 1, postProcessing: true, renderView: 'beauty', ...settings,
  particlesEnabled: true, sparklesEnabled: true, magicRibbonEnabled: true, snowEnabled: true,
  debug: false, particleView: 'beauty', aperture: 0.26, maxBlur: 10,
};

async function capture(page, shot, file, forcePose) {
  const evidence = await page.evaluate(async ({ shot, defaults, seed, time, forcePose }) => {
    const lab = window.renderLab;
    const { engine } = lab;
    lab.settings({ ...defaults, ...shot.settings });
    await lab.treeOptions({ seed, crownProfile: 'Natural', snowCoverage: 0.24 });
    await lab.ready();
    lab.camera(shot.camera ?? 'three-quarter');
    const scene = engine.scenes.current;
    const pose = engine.camera.state;
    engine.camera.controls.maxPolarAngle = Math.PI / 2 + (shot.lowAngle ? 0.35 : 0.035);
    if (shot.lowAngle) {
      pose.position[1] = 0.72;
      engine.camera.restore(pose);
    }
    if (shot.orbit) {
      const x = pose.position[0] - pose.target[0], z = pose.position[2] - pose.target[2];
      pose.position[0] = pose.target[0] - z;
      pose.position[2] = pose.target[2] + x;
      engine.camera.restore(pose);
    }
    if (shot.ribbon !== undefined) {
      const target = scene.particles.ribbon.point(shot.ribbon);
      const base = scene.model.basePosition;
      const direction = target.clone().sub(base);
      direction.y = 0;
      direction.normalize();
      const position = target.clone().addScaledVector(direction, 2.12);
      position.x += direction.z * 0.60;
      position.z -= direction.x * 0.60;
      position.y += 0.24;
      engine.camera.restore({ ...pose, position: position.toArray(), target: target.toArray() });
    }
    if (forcePose) engine.camera.restore(forcePose);
    // Start each composition with identical tree LOD hysteresis, including the M3 comparison.
    const framePose = engine.camera.state;
    const distant = framePose.position.map((p, i) => framePose.target[i] + (p - framePose.target[i]) * 38);
    engine.camera.restore({ ...framePose, position: distant });
    lab.capture(time);
    engine.camera.restore(framePose);
    if (shot.layer) {
      for (const kind of ['far', 'mid', 'near']) {
        scene.scene.getObjectByName('Particles: ' + kind).visible = kind === shot.layer;
      }
    }
    lab.capture(time);
    lab.capture(time);
    const panel = document.querySelector('#lab-panel');
    panel.open = Boolean(shot.settings?.debug);
    if (panel.open) {
      document.querySelector('#statistics').scrollIntoView({ block: 'end' });
    }
    const gl = engine.renderer.gl;
    const glError = gl.getError();
    return { pose: engine.camera.state, time, stats: engine.statistics.snapshot(), effects: engine.pipeline.diagnostics,
      tree: scene.statistics, lighting: scene.lighting.diagnostics(), particles: scene.particles?.statistics,
      drawingBuffer: [gl.drawingBufferWidth, gl.drawingBufferHeight], glError };
  }, { shot, defaults: shotDefaults, seed, time: shot.time ?? fixedTime, forcePose });
  if (evidence.glError) throw new Error('Screenshot ' + shot.name + ' WebGL error ' + evidence.glError);
  await page.screenshot({ path: file, scale: 'css' });
  return { ...shot, file, viewport: page.viewportSize(), ...evidence };
}

async function usingBaseline(browser, errors, run) {
  if (!baselineDist) return;
  const old = await preview({ build: { outDir: resolve(baselineDist) },
    preview: { host: '127.0.0.1', port: port + 1, strictPort: true } });
  try {
    const { page, context } = await openEvidence(browser, 'http://127.0.0.1:' + (port + 1), errors,
      { width: 1280, height: 720 });
    try { return await run(page); }
    finally { await context.close(); }
  } finally { await old.close(); }
}

async function comparison(browser, errors, result) {
  const baseline = await usingBaseline(browser, errors, (page) =>
    capture(page, { name: 'm3' }, output + '/m3-baseline.png', result.pose));
  if (!baseline) return;
  const { width, height } = result.viewport;
  const page = await browser.newPage({ viewport: { width, height: 410 } });
  try {
    const images = await Promise.all([baseline.file, result.file].map((file) => readFile(file, 'base64')));
    await page.setContent('<style>body{margin:0;background:#101a2b;color:#eee;font:14px system-ui}' +
      'main{display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:10px}figure{margin:0}' +
      'img{width:100%;display:block}figcaption{padding:5px 0}</style><main>' +
      images.map((image, index) => '<figure><figcaption>' + (index === 0 ? 'M3 baseline' : 'M4 GPU particles') +
        '</figcaption><img src="data:image/png;base64,' + image + '"></figure>').join('') + '</main>');
    await page.screenshot({ path: shotsDir + '/m4-m3-comparison.png', fullPage: true });
  } finally { await page.close(); }
  return { baseline, current: result.file, file: shotsDir + '/m4-m3-comparison.png' };
}

async function enrich(page, result) {
  return { ...result, ...await page.evaluate(() => {
    const { engine } = window.renderLab;
    const { renderer } = engine;
    const info = renderer.three.info;
    return { pose: engine.camera.state, particles: engine.scenes.current.particles?.statistics ?? null,
      registrations: { geometries: info.memory.geometries, textures: info.memory.textures,
        programs: info.programs?.length ?? null, bufferObjects: null, materialObjects: null },
      glError: renderer.gl.getError() };
  }) };
}

async function runCase(page, scenario) {
  const result = await enrich(page, await measure(page, scenario, seconds, hardwareSettings));
  if (!result.stats.gpuSamples || result.glError) throw new Error('Invalid GPU sample: ' + JSON.stringify(result));
  if (result.particles) {
    const { particlesEnabled, magicRibbonEnabled, snowEnabled, sparklesEnabled } = { ...hardwareSettings, ...scenario.settings };
    const expected = particlesEnabled ? Number(magicRibbonEnabled) + Number(sparklesEnabled) + 3 * Number(snowEnabled) : 0;
    if (result.particles.drawCalls !== expected) throw new Error('Wrong particle configuration: ' + scenario.name);
  }
  console.log(scenario.name + ' | ' + result.stats.fps.toFixed(1) + ' FPS | ' + result.stats.gpuMs.toFixed(3) + ' ms GPU');
  return result;
}

async function stress(page) {
  return page.evaluate(async ({ fixedTime, seed, tiers }) => {
    const lab = window.renderLab;
    const { engine } = lab;
    const { gl, canvas, three } = engine.renderer;
    function snapshot() {
      lab.capture(fixedTime);
      const info = three.info;
      const error = gl.getError();
      if (error) throw new Error('Resource churn WebGL error ' + error);
      return { ...info.memory, programs: info.programs?.length, particles: engine.scenes.current.particles.statistics };
    }
    async function reset() {
      lab.settings({ quality: 'High', particlesEnabled: true, magicRibbonEnabled: true, snowEnabled: true, sparklesEnabled: true });
      await lab.ready();
      await lab.treeOptions({ seed });
      lab.camera('three-quarter');
      return snapshot();
    }
    const reference = await reset();
    const cycles = [];
    for (let i = 0; i < 5; i++) {
      for (const quality of tiers) {
        lab.settings({ quality, magicRibbonEnabled: false, snowEnabled: false, particlesEnabled: false });
        await lab.ready();
        lab.capture(fixedTime);
        lab.settings({ particlesEnabled: true, magicRibbonEnabled: true, snowEnabled: true });
        lab.capture(fixedTime);
      }
      await lab.treeOptions({ seed: seed + i + 1 }, true);
      lab.capture(fixedTime);
      await lab.switchScene('lab');
      await lab.switchScene('tree');
      cycles.push(await reset());
    }
    const extension = gl.getExtension('WEBGL_lose_context');
    if (!extension) throw new Error('Hardware churn requires WEBGL_lose_context');
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Context did not restore')), 18000);
      canvas.addEventListener('webglcontextlost', () => setTimeout(() => extension.restoreContext(), 600), { once: true });
      canvas.addEventListener('webglcontextrestored', () => { clearTimeout(timeout); resolve(); }, { once: true });
      extension.loseContext();
    });
    const restored = await reset();
    if (gl.isContextLost() || !canvas.dataset.rendered || restored.particles.drawCalls !== 5) throw new Error('Particle recovery failed');
    for (const cycle of [...cycles, restored]) {
      if (cycle.geometries !== reference.geometries || cycle.textures !== reference.textures) {
        throw new Error('Geometry or texture registrations changed: ' + JSON.stringify({ reference, cycles, restored }));
      }
    }
    // Direct/HDR program variants are warmed on the first quality cycle. Context recovery starts a new cache.
    if (!cycles.every((cycle) => cycle.programs === cycles[0].programs) || restored.programs > cycles[0].programs) {
      throw new Error('Program registrations grew: ' + JSON.stringify({ reference, cycles, restored }));
    }
    return { reference, cycles, restored };
  }, { fixedTime, seed, tiers });
}

async function soak(page) {
  await enrich(page, await measure(page, { name: 'High 1080p orbit warmup', orbit: true }, 1, hardwareSettings));
  const slices = [];
  for (let i = 0; i < 5; i++) {
    await page.evaluate(() => window.renderLab.engine.statistics.beginSample());
    await page.waitForTimeout(soakSeconds * 200);
    const sample = await page.evaluate(() => {
      const { engine } = window.renderLab;
      return { stats: engine.statistics.endSample(), effects: engine.pipeline.diagnostics,
        lighting: engine.scenes.current.lighting.diagnostics() };
    });
    const result = await enrich(page, sample);
    if (result.glError || !result.stats.gpuSamples) throw new Error('Invalid soak window ' + (i + 1));
    slices.push(result);
    console.log('Soak window ' + (i + 1) + '/5: ' + result.stats.gpuMs.toFixed(3) + ' ms GPU');
  }
  const reference = JSON.stringify(slices[0].registrations);
  if (slices.some(({ registrations }) => JSON.stringify(registrations) !== reference)) {
    throw new Error('Registration counts changed during soak');
  }
  return { seconds: soakSeconds, slices };
}

async function captureOrbit(page) {
  await page.setViewportSize({ width: 640, height: 360 });
  const directory = output + '/orbit';
  await mkdir(directory, { recursive: true });
  await page.evaluate(async ({ seed, fixedTime, settings }) => {
    const lab = window.renderLab;
    lab.settings({ ...settings, quality: 'High' });
    await lab.treeOptions({ seed, crownProfile: 'Natural', snowCoverage: 0.24 });
    await lab.ready();
    lab.camera('three-quarter');
    lab.capture(fixedTime);
    const { engine } = lab;
    engine.loop.time.timeScale = 4;
    engine.camera.controls.enableDamping = false;
    engine.camera.controls.autoRotate = true;
    engine.camera.controls.autoRotateSpeed = 12.5;
  }, { seed, fixedTime, settings });
  const poses = [];
  const frameCount = 72;
  for (let frame = 0; frame < frameCount; frame++) {
    poses.push(await page.evaluate((frame) => {
      const { engine } = window.renderLab;
      if (frame) engine.step();
      return { time: engine.loop.time.elapsedTime, pose: engine.camera.state };
    }, frame));
    await page.screenshot({ path: directory + '/' + String(frame).padStart(3, '0') + '.png', scale: 'css' });
  }
  return { directory, poses, frames: frameCount, fps: 15, viewport: page.viewportSize() };
}

await mkdir(output, { recursive: true });
if (!hardware) await mkdir(shotsDir, { recursive: true });
await withEvidence({ port, gpu, run: async ({ browser, open, errors, platform }) => {
  if (flags.has('--baseline-only')) {
    const result = await usingBaseline(browser, errors, async (page) => {
      const renderer = await page.evaluate(() => window.renderLab.engine.renderer.capabilities);
      requireHardware(renderer);
      const baseline = [];
      for (const scenario of paired) baseline.push(await runCase(page, scenario));
      return { renderer, baseline };
    });
    if (!result) throw new Error('Set M4_BASELINE_DIST for the actual M3 build');
    const metadata = { date: new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' }),
      browser: browser.version(), platform, seed, fixedTime, errors, warmupSeconds, sampleSeconds: seconds };
    await writeFile(output + '/baseline.json', JSON.stringify({ ...metadata, ...result }, null, 2) + '\n');
    return;
  }
  const { page, context } = await open({ width: 1280, height: 720 });
  const renderer = await page.evaluate(() => window.renderLab.engine.renderer.capabilities);
  if (gpu) {
    requireHardware(renderer);
    if (hardware && !renderer.gpu.includes('RTX 4060 Ti')) throw new Error('Expected RTX 4060 Ti: ' + renderer.gpu);
  }
  const report = { date: new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' }),
    platform, browser: browser.version(), renderer, errors, seed, fixedTime };
  if (hardware) {
    if (flags.has('--costs')) {
      report.costs = await effectCosts(page, { ...settings, particlesEnabled: true, magicRibbonEnabled: true, snowEnabled: true, sparklesEnabled: true }, [
        { name: 'All particles', section: 'scene', off: { particlesEnabled: false } },
        { name: 'Ribbon only', section: 'scene', on: ribbonOnly, off: { particlesEnabled: false } },
        { name: 'Snow only', section: 'scene', on: snowOnly, off: { particlesEnabled: false } },
        { name: 'Sparkles only', section: 'scene', on: sparklesOnly, off: { particlesEnabled: false } },
      ], 48);
      if (!report.costs.effects?.every(({ pairs }) => pairs >= 20)) throw new Error('Insufficient paired GPU queries');
    } else if (flags.has('--stress')) {
      report.stress = await stress(page);
    } else if (flags.has('--soak')) {
      report.soak = await soak(page);
    } else {
      report.warmupSeconds = warmupSeconds;
      report.sampleSeconds = seconds;
      report.scenarios = [];
      for (const scenario of scenarios.filter(({ name }) => !process.env.M4_SCENARIO || name.includes(process.env.M4_SCENARIO))) {
        report.scenarios.push(await runCase(page, scenario));
        await writeFile(output + '/matrix.json', JSON.stringify(report, null, 2) + '\n');
      }
      if (!report.scenarios.length) throw new Error('No performance case matched M4_SCENARIO');
    }
  } else if (flags.has('--orbit-frames')) {
    report.orbit = await captureOrbit(page);
  } else {
    report.screenshots = [];
    for (const shot of shots.filter(({ name }) => !process.env.M4_SHOT || name.includes(process.env.M4_SHOT))) {
      const client = shot.mobile ? await open({ width: 390, height: 844 }, true) : { page };
      try {
        report.screenshots.push(await capture(client.page, shot, shotsDir + '/m4-' + shot.name + '.png'));
        console.log('Captured ' + shot.name);
      } finally { if (shot.mobile) await client.context.close(); }
    }
    if (!report.screenshots.length) throw new Error('No screenshot matched M4_SHOT');
    const current = report.screenshots.find(({ name }) => name === 'particles-on');
    if (current) report.comparison = await comparison(browser, errors, current);
  }
  const reportName = flags.has('--soak') ? 'soak' : flags.has('--stress') ? 'stress' :
    flags.has('--costs') ? 'costs' : hardware ? 'matrix' : flags.has('--draft') ? 'draft' :
      flags.has('--orbit-frames') ? 'orbit' : 'captures';
  await writeFile(output + '/' + reportName + '.json', JSON.stringify(report, null, 2) + '\n');
  await context.close();
} });
