import { chromium } from 'playwright';
import { preview } from 'vite';
import { release } from 'node:os';

export const seed = 20261204;
export const fixedTime = 1.25;
export const warmupSeconds = 2;
export const softwareArgs = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

export async function withEvidence({ port, gpu, gpuArgs = [], run }) {
  const server = await preview({ build: { outDir: process.env.EVIDENCE_DIST ?? 'dist' }, preview: { host: '127.0.0.1', port, strictPort: true } });
  let browser;
  const errors = [];
  try {
    browser = await chromium.launch(gpu
      ? { channel: 'msedge', headless: false, args: gpuArgs }
      : { args: softwareArgs });
    const origin = 'http://127.0.0.1:' + port;
    const open = (viewport, mobile = false, scene = 'tree') => openEvidence(browser, origin, errors, viewport, mobile, scene);
    await run({ browser, open, errors, platform: process.platform + ' ' + release() });
    if (errors.length) throw new Error(errors.join('\n'));
  } finally {
    await browser?.close();
    await server.close();
  }
}

export async function openEvidence(browser, origin, errors, viewport, mobile = false, scene = 'tree') {
  const context = await browser.newContext({
    viewport, deviceScaleFactor: mobile ? 3 : 1, isMobile: mobile, hasTouch: mobile,
  });
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' || /shader error|GL_INVALID|WebGL:\s*INVALID/i.test(message.text())) errors.push(message.text());
  });
  await page.goto(origin + '/?capture&scene=' + scene);
  await page.waitForFunction(() => window.renderLab && document.querySelector('canvas').dataset.rendered);
  return { page, context };
}

export function requireHardware(renderer) {
  if (renderer.gpu === 'N/A' || /swiftshader|software|basic render|llvmpipe|warp/i.test(renderer.gpu)) {
    throw new Error('Hardware run requires a verified physical WebGL renderer. Reported: ' + renderer.gpu);
  }
}

export async function measure(page, scenario, seconds, baseSettings = {}) {
  await page.setViewportSize({ width: scenario.width ?? 1920, height: scenario.height ?? 1080 });
  await page.evaluate(async ({ baseSettings, scenario, seed, fixedTime }) => {
    const { quality = 'High', camera = 'three-quarter', shadows = baseSettings.shadows ?? true,
      orbit = false, foliagePartition = 'regions', settings = {} } = scenario;
    const lab = window.renderLab;
    lab.capture(fixedTime);
    const pending = lab.treeOptions({ seed, snowCoverage: 0.24, crownProfile: 'Natural', foliagePartition });
    lab.settings({ quality, debug: false, postProcessing: true, bloom: true, exposure: 1, ...baseSettings, shadows, ...settings });
    await pending;
    await lab.ready();
    lab.camera(camera);
    lab.engine.camera.controls.autoRotate = orbit;
    lab.engine.camera.controls.autoRotateSpeed = 1.85;
    lab.engine.resume('capture');
  }, { baseSettings, scenario, seed, fixedTime });
  await page.waitForTimeout(warmupSeconds * 1000);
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
      ...(engine.pipeline.diagnostics && { effects: engine.pipeline.diagnostics, lights: engine.scenes.current.lighting?.diagnostics() }),
    };
  });
  if (!result.stats.samples) throw new Error('No frames sampled: ' + scenario.name);
  return { ...scenario, cssViewport: page.viewportSize(), ...result };
}
