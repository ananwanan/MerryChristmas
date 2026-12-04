import { chromium } from 'playwright';
import { preview } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { release } from 'node:os';

const hardware = process.argv.includes('--hardware');
const seconds = Number(process.env.M1_SAMPLE_SECONDS ?? 10);
const server = await preview({ preview: { host: '127.0.0.1', port: 4181, strictPort: true } });
let browser;
try {
  browser = await chromium.launch(hardware ? { channel: 'msedge', headless: false } : {
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const desktop = { width: 1280, height: 720 };
  const page = await browser.newPage({ viewport: desktop, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' || /shader error|GL_INVALID/i.test(message.text())) errors.push(message.text());
  });
  await page.goto('http://127.0.0.1:4181/?capture');
  await page.waitForFunction(() => window.renderLab && document.querySelector('canvas').dataset.rendered);
  const renderer = await page.evaluate(() => window.renderLab.engine.renderer.capabilities);
  if (!hardware) {
    await mkdir('docs/screenshots', { recursive: true });
    async function shot(name, settings = {}) {
      await page.evaluate((patch) => {
        window.renderLab.settings(patch);
        window.renderLab.capture(1.25);
      }, settings);
      await page.screenshot({ path: 'docs/screenshots/m1-' + name + '.png' });
    }

    await shot('desktop-high');
    await shot('bloom-on');
    await shot('bloom-off', { bloom: false });
    await page.evaluate(() => {
      const { camera } = window.renderLab.engine;
      camera.restore({ position: [5.35, 4.6, 6.9], target: [0, 1.53, 0], quaternion: [0, 0, 0, 1] });
    });
    await shot('materials', { bloom: true });
    await page.evaluate(() => window.renderLab.engine.resetCamera());
    await page.locator('#lab-panel summary').click();
    await shot('debug-panel', { debug: true });
    await page.locator('#lab-panel summary').click();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => document.querySelector('canvas').width === 390);
    await page.evaluate(() => window.renderLab.engine.resetCamera());
    await shot('mobile-medium', { debug: false, quality: 'Medium' });
    await page.setViewportSize(desktop);
    await page.waitForFunction(() => document.querySelector('canvas').width === 1280);
  }
  await page.evaluate(() => {
    window.renderLab.settings({ quality: 'High', debug: false });
    window.renderLab.engine.resetCamera();
    window.renderLab.engine.resume('capture');
  });
  await page.waitForTimeout(2000);
  const stats = await page.evaluate(async (duration) => {
    const intervals = await new Promise((resolve) => {
      const values = [];
      let start;
      let last;
      function frame(now) {
        start ??= now;
        if (last !== undefined) values.push(now - last);
        last = now;
        if (now - start < duration) requestAnimationFrame(frame);
        else resolve(values);
      }
      requestAnimationFrame(frame);
    });
    const ordered = [...intervals].sort((a, b) => a - b);
    const average = intervals.reduce((sum, value) => sum + value, 0) / intervals.length;
    return {
      ...window.renderLab.engine.statistics.snapshot(), samples: intervals.length,
      fps: 1000 / average, frameMs: average, p95Ms: ordered[Math.ceil(ordered.length * 0.95) - 1],
    };
  }, seconds * 1000);
  const result = {
    platform: process.platform + ' ' + release(), browser: browser.version(),
    mode: hardware ? 'Headed Microsoft Edge' : 'Chromium Headless Shell / SwiftShader',
    renderer, seconds, stats, errors,
  };
  await mkdir('test-results', { recursive: true });
  await writeFile('test-results/m1-' + (hardware ? 'hardware' : 'software') + '.json', JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
  if (errors.length) process.exitCode = 1;
} finally {
  await browser?.close();
  await server.close();
}
