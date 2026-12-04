import { chromium } from 'playwright';
import { preview } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { release } from 'node:os';

const hardware = process.argv.includes('--hardware');
const gpuCaptures = process.argv.includes('--gpu-captures');
const draft = process.argv.includes('--draft');
const scenarioFilter = process.env.M2_SCENARIO;
const seconds = Number(process.env.M2_SAMPLE_SECONDS ?? 30);
if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 300) throw new Error('Invalid M2_SAMPLE_SECONDS');
const output = '.m2-results';
const screenshots = draft ? output + '/draft' : 'docs/screenshots';
const hardwarePath = output + '/hardware' + (scenarioFilter ? '-filtered' : '') + '.json';
const server = await preview({ preview: { host: '127.0.0.1', port: 4182, strictPort: true } });
let browser;
const errors = [];
const url = 'http://127.0.0.1:4182/?capture&scene=tree';

async function open(viewport, mobile = false) {
  const context = await browser.newContext({
    viewport, deviceScaleFactor: mobile ? 3 : 1, isMobile: mobile, hasTouch: mobile,
  });
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' || /shader error|GL_INVALID|WebGL:\s*INVALID/i.test(message.text())) errors.push(message.text());
  });
  await page.goto(url);
  await page.waitForFunction(() => window.renderLab && document.querySelector('canvas').dataset.rendered);
  return { page, context };
}

async function capture(page, name, camera, settings = {}, options = {}, debug = {}) {
  const metrics = await page.evaluate(async ({ camera, settings, options, debug }) => {
    const lab = window.renderLab;
    const pending = lab.treeOptions({ seed: 20261204, crownProfile: 'Natural', snowCoverage: 0.24, ...options });
    lab.settings({ quality: 'High', exposure: 1, bloom: true, shadows: true, ...settings });
    await pending;
    await lab.ready();
    lab.treeDebug({ overlay: 'none', wood: true, needles: true, snow: true, ...debug });
    lab.camera(camera);
    lab.capture(1.25);
    lab.capture(1.25);
    return {
      pose: lab.engine.camera.state, stats: lab.engine.statistics.snapshot(),
      tree: lab.engine.scenes.current.statistics,
      drawingBuffer: [lab.engine.renderer.gl.drawingBufferWidth, lab.engine.renderer.gl.drawingBufferHeight],
    };
  }, { camera, settings, options, debug });
  await page.screenshot({ path: screenshots + '/m2-' + name + '.png', scale: 'css' });
  return { name, cssViewport: page.viewportSize(), camera, settings, options, debug, ...metrics };
}

async function evidence(page) {
  await mkdir(screenshots, { recursive: true });
  const shots = [];
  for (const [name, camera] of Object.entries({
    'tree-front': 'front', 'tree-three-quarter': 'three-quarter', 'tree-back': 'back', 'tree-top': 'top',
    'trunk-detail': 'trunk', 'branch-detail': 'branch', 'needle-macro': 'macro', 'snow-detail': 'snow',
  })) shots.push(await capture(page, name, camera));
  shots.push(await capture(page, 'skeleton-debug', 'three-quarter', {}, {}, { overlay: 'skeleton', needles: false, snow: false }));
  shots.push(await capture(page, 'attachments-debug', 'three-quarter', {}, {}, { overlay: 'attachments' }));
  for (const quality of ['Low', 'Medium', 'High', 'Ultra']) {
    shots.push(await capture(page, quality.toLowerCase(), 'three-quarter', { quality }));
  }
  shots.push(await capture(page, 'bloom-off', 'three-quarter', { bloom: false }));
  shots.push(await capture(page, 'classic-no-snow', 'three-quarter', {}, { crownProfile: 'Classic', snowCoverage: 0 }));
  shots.push(await capture(page, 'slender-moderate-snow', 'three-quarter', {}, { crownProfile: 'Slender', snowCoverage: 0.52 }));
  const { page: mobile, context } = await open({ width: 390, height: 844 }, true);
  try { shots.push(await capture(mobile, 'mobile', 'three-quarter', { quality: 'Medium' })); }
  finally { await context.close(); }
  return shots;
}

async function measure(page, scenario) {
  await page.setViewportSize({ width: scenario.width ?? 1920, height: scenario.height ?? 1080 });
  await page.evaluate(async ({ quality = 'High', camera = 'three-quarter', shadows = true, orbit = false, foliagePartition = 'regions' }) => {
    const lab = window.renderLab;
    lab.capture(1.25);
    const pending = lab.treeOptions({ foliagePartition });
    lab.settings({ quality, shadows, debug: false, postProcessing: true, bloom: true, exposure: 1 });
    await pending;
    await lab.ready();
    lab.camera(camera);
    lab.engine.camera.controls.autoRotate = orbit;
    lab.engine.camera.controls.autoRotateSpeed = 1.85;
    lab.engine.resume('capture');
  }, scenario);
  await page.waitForTimeout(2000);
  await page.evaluate(() => window.renderLab.engine.statistics.beginSample());
  await page.waitForTimeout(seconds * 1000);
  const result = await page.evaluate(() => {
    const { engine } = window.renderLab;
    const { gl, canvas } = engine.renderer;
    return {
      stats: engine.statistics.endSample(), tree: engine.scenes.current.statistics,
      drawingBuffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
      cssCanvas: [canvas.clientWidth, canvas.clientHeight],
      hdr: engine.pipeline.hdr, bloom: engine.pipeline.bloomEnabled, msaaSamples: engine.pipeline.samples,
      shadows: engine.renderer.three.shadowMap.enabled,
    };
  });
  if (!result.stats.samples) throw new Error('No frames sampled: ' + scenario.name);
  return { ...scenario, cssViewport: page.viewportSize(), ...result };
}

async function exercise(page) {
  return page.evaluate(async () => {
    const lab = window.renderLab;
    const records = [];
    await lab.treeOptions({ foliagePartition: 'regions' });
    lab.camera('three-quarter');
    const snapshot = (label) => {
      lab.capture(1.25);
      lab.capture(1.25);
      const { geometries, textures } = lab.engine.statistics.snapshot();
      records.push({ label, geometries, textures, tree: lab.engine.scenes.current.statistics });
    };
    lab.settings({ quality: 'High' });
    await lab.ready();
    snapshot('baseline');
    for (let cycle = 1; cycle <= 5; cycle++) {
      for (const quality of ['Low', 'Medium', 'Ultra', 'High']) {
        lab.settings({ quality });
        await lab.ready();
        snapshot(quality + '-' + cycle);
        await new Promise((resolve) => setTimeout(resolve, 35));
      }
      await lab.treeOptions({ seed: 20261204 + cycle }, true);
      snapshot('seed-' + cycle);
      await lab.treeOptions({ seed: 20261204 }, true);
      snapshot('restore-' + cycle);
    }
    return records;
  });
}

try {
  browser = await chromium.launch(hardware || gpuCaptures
    ? { channel: 'msedge', headless: false }
    : { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const { page, context } = await open({ width: 1280, height: 720 });
  const renderer = await page.evaluate(() => window.renderLab.engine.renderer.capabilities);
  const report = { platform: process.platform + ' ' + release(), browser: browser.version(), renderer, errors };
  await mkdir(output, { recursive: true });
  if (hardware) {
    if (renderer.gpu === 'N/A' || /swiftshader|software|basic render|llvmpipe|warp/i.test(renderer.gpu)) {
      throw new Error('Hardware run requires a verified physical WebGL renderer. Reported: ' + renderer.gpu);
    }
    report.sampleSeconds = seconds;
    report.warmupSeconds = 2;
    report.scenarios = [];
    report.churn = [];
    const scenarios = [
      ...['Low', 'Medium', 'High', 'Ultra'].map((quality) => ({ name: quality + ' 1080p', quality })),
      { name: 'High 720p', width: 1280, height: 720 },
      { name: 'High 1440p', width: 2560, height: 1440 },
      { name: 'High macro / regions', camera: 'macro' },
      { name: 'High macro / whole tree', camera: 'macro', foliagePartition: 'whole' },
      { name: 'High / shadows off', shadows: false },
      { name: 'High / orbit', orbit: true },
    ].filter((scenario) => !scenarioFilter || scenario.name === scenarioFilter);
    if (!scenarios.length) throw new Error('Unknown M2_SCENARIO: ' + scenarioFilter);
    for (const scenario of scenarios) {
      const result = await measure(page, scenario);
      report.scenarios.push(result);
      console.log(JSON.stringify(result));
      await writeFile(hardwarePath, JSON.stringify(report, null, 2));
    }
    await page.evaluate(() => { window.renderLab.engine.camera.controls.autoRotate = false; });
    if (!scenarioFilter) report.churn = await exercise(page);
  } else report.screenshots = await evidence(page);
  await writeFile(hardware ? hardwarePath : output + '/' + (draft ? 'draft' : 'render') + '.json', JSON.stringify(report, null, 2));
  await context.close();
  if (errors.length) throw new Error(errors.join('\n'));
} finally {
  await browser?.close();
  await server.close();
}
