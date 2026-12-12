import { expect, test, type Page } from '@playwright/test';
import type { ChristmasTreeScene } from '../../src/scene/tree/ChristmasTreeScene';

const filmUrl = '/?capture&captureAudio&scene=winter&quality=Low';
const snapshot = (page: Page) => page.evaluate(() => window.renderLab!.engine.audio.diagnostics());

async function ready(page: Page, url = filmUrl) {
  await page.goto(url);
  await expect(page.locator('canvas')).toHaveAttribute('data-rendered', 'true', { timeout: 45_000 });
}

async function enable(page: Page) {
  await page.locator('#audio-panel summary').click();
  await page.getByRole('button', { name: 'Enable Sound' }).click();
  await expect(page.getByRole('button', { name: 'Mute', exact: true })).toBeVisible();
  await page.locator('#audio-panel summary').click();
}

test('gesture gating, volume and mute persist, and reload remains locked', async ({ page }) => {
  test.setTimeout(100_000);
  await page.setViewportSize({ width: 550, height: 400 });
  await ready(page, '/?scene=lab');
  await page.locator('#audio-panel summary').click();
  await expect(page.getByRole('button', { name: 'Enable Sound' })).toBeVisible();
  await page.getByRole('button', { name: 'Enable Sound' }).click();
  await expect(page.getByRole('button', { name: 'Mute', exact: true })).toBeVisible();
  await page.locator('#sound-masterVolume').focus();
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowRight');
  await page.locator('#mute-sound').click();
  await expect(page.locator('#mute-sound')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#mute-sound').click();
  await expect(page.locator('#mute-sound')).toHaveAttribute('aria-pressed', 'false');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('#audio-panel summary').click();
  await expect(page.getByRole('button', { name: 'Enable Sound' })).toBeVisible();
  await expect(page.locator('#sound-masterVolume')).toHaveValue('0.01');
});

test('real buffers follow film transport, pause reasons, loops, scene changes and remount', async ({ page }) => {
  test.setTimeout(130_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 550, height: 400 });
  await ready(page);
  expect(await snapshot(page)).toMatchObject({ context: 'uninitialized', active: 0 });
  await enable(page);
  await page.evaluate(() => window.renderLab!.engine.resume('capture'));
  await expect.poll(async () => (await snapshot(page)).music, { timeout: 15_000 }).toBe('explore');
  await expect.poll(async () => (await snapshot(page)).spatial).toBeGreaterThan(0);
  await page.evaluate(async () => {
    const lab = window.renderLab!;
    const score = lab.engine.audio.diagnostics();
    if (!score.unlocked) throw new Error('Missing running AudioContext');
    lab.film.play();
    for (let i = 0; i < 20; i++) lab.film.seek(18 + i);
  });
  await expect.poll(async () => (await snapshot(page)).music).toBe('score');
  await expect.poll(async () => {
    const audio = await snapshot(page);
    return Math.abs((audio.musicTime ?? -90) - audio.filmTime);
  }, { timeout: 12_000 }).toBeLessThan(.15);
  const aligned = await snapshot(page);
  expect(aligned.cues['tree-ignition']).toBeUndefined();
  const transparent = await page.evaluate(() => {
    const lab = window.renderLab!;
    lab.film.pause();
    lab.engine.pause('visibility');
    lab.engine.pause('pagehide');
    lab.engine.resume('pagehide');
    return lab.engine.loop.time.paused;
  });
  expect(transparent).toBe(true);
  await expect.poll(async () => (await snapshot(page)).active).toBe(0);
  await page.evaluate(() => {
    const lab = window.renderLab!;
    lab.engine.resume('visibility');
    lab.film.play();
    lab.engine.film.timeline.loop = true;
    lab.film.seek(89.9);
  });
  await expect.poll(async () => (await snapshot(page)).cues['film-end']).toBe(1);
  await expect.poll(async () => (await snapshot(page)).cues['film-start']).toBeGreaterThanOrEqual(2);
  await page.evaluate(() => {
    const lab = window.renderLab!;
    const timeline = lab.engine.film.timeline;
    timeline.loop = false;
    timeline.restart();
    lab.film.seek(23);
    lab.engine.requestRender();
  });
  await expect.poll(async () => (await snapshot(page)).voices.filter(id => id === 'score').length).toBe(1);
  await page.getByRole('button', { name: 'Greeting Card' }).click();
  await expect.poll(async () => (await snapshot(page)).music).toBeUndefined();
  expect((await snapshot(page)).mode).toBe('card');
  await page.evaluate(() => {
    const lab = window.renderLab!;
    lab.engine.film.timeline.playbackRate = 16;
    lab.film.play();
  });
  await expect.poll(async () => (await snapshot(page)).active).toBe(0);
  await page.evaluate(async () => window.renderLab!.switchScene('lab'));
  await expect.poll(async () => (await snapshot(page)).active).toBe(0);
  const old = await page.evaluateHandle(() => window.renderLab!.engine.audio);
  await page.evaluate(() => { window.renderLab!.remount(); });
  await expect.poll(() => old.evaluate(audio => audio.diagnostics().context)).toBe('closed');
  expect(await snapshot(page)).toMatchObject({ context: 'uninitialized', active: 0 });
  expect(errors).toEqual([]);
});

test('capture is silent, missing audio support and failed downloads preserve rendering', async ({ page, context }) => {
  test.setTimeout(100_000);
  await page.setViewportSize({ width: 420, height: 320 });
  await ready(page, '/?capture&scene=winter&quality=Low&coco=off');
  await page.evaluate(() => { window.renderLab!.settings({ audioEnabled: true }); window.renderLab!.film.play(); });
  expect(await snapshot(page)).toMatchObject({ context: 'uninitialized', active: 0 });
  await page.route('**/audio/**', route => route.abort());
  await ready(page);
  await enable(page);
  await expect.poll(async () => (await snapshot(page)).failed).toBeGreaterThan(0);
  await expect(page.locator('canvas')).toHaveAttribute('data-rendered', 'true');
  const unsupported = await context.newPage();
  await unsupported.addInitScript(() => {
    Object.defineProperty(window, 'AudioContext', { value: undefined });
    Object.defineProperty(window, 'webkitAudioContext', { value: undefined });
  });
  await ready(unsupported);
  await unsupported.locator('#audio-panel summary').click();
  await unsupported.getByRole('button', { name: 'Enable Sound' }).click();
  await expect(unsupported.locator('#audio-status')).toHaveText('Sound is unavailable in this browser');
});

test('Coco and gift voices follow interactions and release with positioning and graphics changes', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 480, height: 360 });
  await ready(page);
  await enable(page);
  await page.evaluate(async () => {
    const lab = window.renderLab!;
    await lab.ready();
    lab.capture(1.25);
    lab.camera('coco-overview');
    // Keep the projected pick target at the known M7 pose while real audio
    // decodes. A capture pause would also suspend the audio clock.
    lab.engine.loop.time.timeScale = 0;
    lab.engine.resume('capture');
  });
  // A zero pending count before the first Explore update is not readiness.
  // The two long music buffers can still be decoding after 15 s on SwiftShader.
  await expect.poll(() => snapshot(page), { timeout: 45_000 }).toMatchObject({
    loading: 0, failed: 0, context: 'running', mode: 'explore', music: 'explore',
  });
  const point = await page.evaluate(() => {
    const lab = window.renderLab!;
    const engine = lab.engine;
    const scene = engine.scenes.current as ChristmasTreeScene;
    const point = scene.coco!.getWorldPosition();
    point.y += .23;
    point.project(engine.camera.camera);
    const bounds = engine.renderer.canvas.getBoundingClientRect();
    return { x: bounds.left + (point.x + 1) * bounds.width / 2, y: bounds.top + (1 - point.y) * bounds.height / 2,
      hit: scene.pick(point.x, point.y, engine.camera.camera), mode: engine.audio.diagnostics().mode };
  });
  expect(point).toMatchObject({ hit: 'coco', mode: 'explore' });
  await page.mouse.click(point.x, point.y);
  await page.evaluate(() => { window.renderLab!.engine.loop.time.timeScale = 1; });
  const coco = (await snapshot(page)).effects;
  expect((coco.coco ?? 0) + (coco['coco-soft'] ?? 0)).toBe(1);
  const gifts = await page.evaluate(() => {
    const lab = window.renderLab!;
    for (let i = 0; i < 20; i++) lab.gift('gift-2');
    return lab.engine.audio.diagnostics();
  });
  expect(gifts.effects['gift-open']).toBeGreaterThan(0);
  expect(gifts.effects['gift-close']).toBeGreaterThan(0);
  expect(gifts.limited).toBeGreaterThan(0);
  expect(gifts.spatial).toBeLessThanOrEqual(6);
  await page.locator('#audio-panel summary').click();
  await page.getByRole('checkbox', { name: '3D positioning' }).uncheck();
  await page.locator('#audio-panel summary').click();
  await expect.poll(async () => (await snapshot(page)).spatial).toBe(0);
  const recovery = await page.evaluate(async () => {
    const lab = window.renderLab!;
    const engine = lab.engine;
    const extension = engine.renderer.gl.getExtension('WEBGL_lose_context');
    if (!extension) return;
    engine.pause('visibility');
    const canvas = engine.renderer.canvas;
    const lost = new Promise<void>(resolve => canvas.addEventListener('webglcontextlost', () => resolve(), { once: true }));
    const restored = new Promise<void>(resolve => canvas.addEventListener('webglcontextrestored', () => resolve(), { once: true }));
    extension.loseContext();
    await lost;
    await new Promise(resolve => setTimeout(resolve, 500));
    extension.restoreContext();
    await restored;
    await lab.ready();
    return { paused: engine.loop.time.paused, voices: engine.audio.diagnostics().active };
  });
  expect(recovery).toEqual({ paused: true, voices: 0 });
  await page.evaluate(() => window.renderLab!.engine.resume('visibility'));
  await expect.poll(async () => (await snapshot(page)).music).toBe('explore');
});
