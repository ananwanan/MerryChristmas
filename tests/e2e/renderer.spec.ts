import { expect, test, type Page } from '@playwright/test';
import type {} from '../../src/app/Application';

async function start(page: Page, path = '/?capture') {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' || /shader error|GL_INVALID/i.test(message.text())) errors.push(message.text());
  });
  await page.goto(path);
  await expect(page.locator('canvas')).toHaveAttribute('data-rendered', 'true');
  return errors;
}

test('real frames, pause reasons, single step and remount', async ({ page }) => {
  const errors = await start(page);
  await page.evaluate(() => {
    const { engine } = window.renderLab!;
    engine.resume('capture');
    engine.start();
    engine.start();
  });
  const frame = () => page.evaluate(() => window.renderLab!.engine.loop.time.frameIndex);
  const before = await frame();
  await expect.poll(frame).toBeGreaterThan(before + 2);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
  });
  const paused = await frame();
  await page.waitForTimeout(180);
  expect(await frame()).toBe(paused);
  await page.evaluate(() => window.renderLab!.engine.step());
  expect(await frame()).toBe(paused + 1);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(180);
  expect(await frame()).toBe(paused + 1);
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await expect.poll(frame).toBeGreaterThan(paused + 1);
  const remount = await page.evaluate(async () => {
    const prior = window.renderLab!.engine;
    window.renderLab!.remount();
    const frame = prior.loop.time.frameIndex;
    await new Promise((resolve) => setTimeout(resolve, 120));
    return { changed: prior !== window.renderLab!.engine, oldStopped: frame === prior.loop.time.frameIndex };
  });
  expect(remount).toEqual({ changed: true, oldStopped: true });
  expect(errors).toEqual([]);
});

test('orbit, zoom, resize and reset preserve the intended camera state', async ({ page }) => {
  const errors = await start(page);
  await page.evaluate(() => window.renderLab!.engine.resume('capture'));
  const pose = () => page.evaluate(() => {
    const state = window.renderLab!.engine.camera.state;
    return {
      angle: Math.atan2(state.position[0] - state.target[0], state.position[2] - state.target[2]),
      distance: Math.hypot(...state.position.map((value, i) => value - state.target[i])),
    };
  });
  const initial = await pose();
  await page.mouse.move(640, 280);
  await page.mouse.down();
  await page.mouse.move(740, 310, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => Math.abs((await pose()).angle)).toBeGreaterThan(0.15);
  await page.mouse.wheel(0, -460);
  await expect.poll(async () => (await pose()).distance).toBeLessThan(initial.distance);
  await page.setViewportSize({ width: 850, height: 720 });
  await expect(page.locator('canvas')).toHaveJSProperty('width', 850);
  expect(Math.abs((await pose()).angle)).toBeGreaterThan(0.15);
  await page.getByRole('button', { name: 'Reset view' }).click();
  await expect.poll(async () => Math.abs((await pose()).angle)).toBeLessThan(0.001);
  expect(errors).toEqual([]);
});

test('HDR, bloom, DPR and repeated scene and quality changes', async ({ page }) => {
  const errors = await start(page);
  const result = await page.evaluate(() => {
    const lab = window.renderLab!;
    const { engine } = lab;
    // The composer lazily allocates each ping-pong target on first use.
    lab.capture(0);
    lab.capture(0);
    const baseline = engine.statistics.snapshot();
    const available = engine.renderer.capabilities.hdr;
    const original = engine.scenes.current;
    const tiers = [];
    for (let repeat = 0; repeat < 3; repeat++) {
      for (const quality of ['Low', 'Medium', 'Ultra', 'High'] as const) {
        lab.settings({ quality });
        lab.capture(0);
        if (repeat === 0) tiers.push({
          hdr: engine.pipeline.hdr, bloom: engine.pipeline.bloomEnabled,
          width: engine.renderer.width,
        });
      }
      engine.reloadScene();
    }
    lab.settings({ bloom: false });
    const bloomOff = !engine.pipeline.bloomEnabled;
    lab.settings({ postProcessing: false });
    const direct = !engine.pipeline.hdr && !engine.pipeline.bloomEnabled;
    lab.settings({ postProcessing: true, bloom: true });
    lab.capture(0);
    lab.capture(0);
    return {
      available, tiers, bloomOff, direct, swapped: original !== engine.scenes.current,
      start: [baseline.geometries, baseline.textures],
      finish: [engine.statistics.snapshot().geometries, engine.statistics.snapshot().textures],
    };
  });
  expect(result.tiers).toEqual([
    { hdr: false, bloom: false, width: 960 },
    ...Array.from({ length: 3 }, () => ({ hdr: result.available, bloom: result.available, width: 1280 })),
  ]);
  expect(result.bloomOff && result.direct && result.swapped).toBe(true);
  expect(result.finish).toEqual(result.start);
  expect(errors).toEqual([]);
});

test('mobile backing resolution honors the device DPR cap', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
  });
  try {
    const page = await context.newPage();
    const errors = await start(page);
    await page.evaluate(() => window.renderLab!.settings({ quality: 'Medium' }));
    await expect(page.locator('canvas')).toHaveJSProperty('width', 585);
    await expect(page.getByRole('heading', { name: 'Merry Christmas' })).toBeVisible();
    const cdp = await context.newCDPSession(page);
    await page.evaluate(() => window.renderLab!.engine.resume('capture'));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 150, y: 260 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 250, y: 280 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => page.evaluate(() => Math.abs(window.renderLab!.engine.camera.state.position[0])))
      .toBeGreaterThan(0.2);
    expect(errors).toEqual([]);
  } finally { await context.close(); }
});

test('settings and diagnostics persist and restore defaults', async ({ page }) => {
  // Exercise the production storage path without waiting on a procedural tree build.
  await page.setViewportSize({ width: 720, height: 480 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await start(page, '/?scene=lab');
  const panel = page.getByText('Rendering settings', { exact: true });
  await panel.click();
  await page.getByLabel('Quality').selectOption('Low');
  await page.getByLabel('Show diagnostics').check();
  await expect(page.locator('#statistics')).toContainText('Low · Direct');
  await page.reload();
  await panel.click();
  await expect(page.getByLabel('Quality')).toHaveValue('Low');
  await expect(page.getByLabel('Show diagnostics')).toBeChecked();
  await page.getByRole('button', { name: 'Restore defaults' }).click();
  await expect(page.getByLabel('Quality')).toHaveValue('High');
  await expect(page.getByLabel('Show diagnostics')).not.toBeChecked();
});

test('context restores pipeline, settings and camera after real WebGL loss', async ({ page }) => {
  const errors = await start(page);
  const original = await page.evaluate(() => {
    const { engine } = window.renderLab!;
    const gl = engine.renderer.gl;
    const extension = gl.getExtension('WEBGL_lose_context');
    if (!extension) return null;
    window.renderLab!.settings({ quality: 'Medium', bloom: false });
    const saved = { state: engine.camera.state, hdr: engine.pipeline.hdr };
    engine.renderer.canvas.addEventListener('webglcontextlost', () => {
      setTimeout(() => extension.restoreContext(), 350);
    }, { once: true });
    extension.loseContext();
    return saved;
  });
  test.skip(!original, 'WEBGL_lose_context unavailable');
  await expect(page.getByRole('status')).toContainText('connection lost', { timeout: 3000 });
  await expect(page.locator('canvas')).toHaveAttribute('data-rendered', 'true');
  await expect(page.getByRole('status')).toBeHidden();
  const restored = await page.evaluate(() => {
    const { engine } = window.renderLab!;
    return { state: engine.camera.state, hdr: engine.pipeline.hdr, bloom: engine.pipeline.bloomEnabled };
  });
  expect(restored.state.position[2]).toBeCloseTo(original!.state.position[2], 5);
  expect(restored).toMatchObject({ hdr: original!.hdr, bloom: false });
  expect(errors).toEqual([]);
});

test('incomplete HDR framebuffer falls back to direct rendering', async ({ page }) => {
  await page.addInitScript(() => {
    const original = WebGL2RenderingContext.prototype.checkFramebufferStatus;
    let first = true;
    WebGL2RenderingContext.prototype.checkFramebufferStatus = function (target) {
      if (first) {
        first = false;
        return this.FRAMEBUFFER_UNSUPPORTED;
      }
      return original.call(this, target);
    };
  });
  const errors = await start(page);
  expect(await page.evaluate(() => {
    const { renderer, pipeline } = window.renderLab!.engine;
    return { hdrAvailable: renderer.capabilities.hdr, hdr: pipeline.hdr, bloom: pipeline.bloomEnabled };
  })).toEqual({ hdrAvailable: false, hdr: false, bloom: false });
  expect(errors).toEqual([]);
});
