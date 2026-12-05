import { test, expect, type Page } from '@playwright/test';
import type { ChristmasTreeScene } from '../../src/scene/tree/ChristmasTreeScene';

test.describe.configure({ timeout: 120_000 });
async function winter(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (/shader error|INVALID_OPERATION/i.test(message.text())) errors.push(message.text());
  });
  await page.setViewportSize({ width: 420, height: 300 });
  await page.goto('/?capture&scene=winter&quality=Low');
  await expect(page.locator('canvas')).toHaveAttribute('data-rendered', 'true', { timeout: 45_000 });
  return errors;
}

test('decorations affect framebuffer, theme, and fixed-time replay', async ({ page }) => {
  const errors = await winter(page);
  const result = await page.evaluate(async () => {
    const lab = window.renderLab!;
    const scene = lab.engine.scenes.current as ChristmasTreeScene;
    const { gl } = lab.engine.renderer;
    const frame = () => {
      lab.capture(1.25);
      const pixels = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
      gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      return pixels;
    };
    const delta = (a: Uint8Array, b: Uint8Array) => a.reduce((sum, value, i) => sum + Number(Math.abs(value - b[i]) > 3), 0);
    const stats = scene.decorations!.statistics;
    const on = frame();
    lab.capture(8);
    const repeated = delta(on, frame());
    lab.settings({ decorationsEnabled: false });
    const off = delta(on, frame());
    lab.settings({ decorationsEnabled: true, decorationTheme: 'Winter Wonderland' });
    const theme = delta(on, frame());
    return { repeated, off, theme, stats };
  });
  expect(result.stats.ornaments).toBeGreaterThan(25);
  expect(result.stats.gifts).toBeGreaterThan(6);
  expect(result.repeated).toBe(0);
  expect(result.off).toBeGreaterThan(400);
  expect(result.theme).toBeGreaterThan(200);
  expect(errors).toEqual([]);
});

for (const [quality, bulbs] of [['Low', 190], ['Medium', 330], ['High', 500], ['Ultra', 660]] as const) {
  test(quality + ' renders its decoration budget and preserves the logical placement', async ({ page }) => {
    const errors = await winter(page);
    const result = await page.evaluate(async quality => {
      const lab = window.renderLab!;
      const scene = lab.engine.scenes.current as ChristmasTreeScene;
      const signature = scene.decorations!.layout.signature;
      lab.settings({ quality });
      await lab.ready();
      lab.capture(1.25);
      const stats = scene.decorations!.statistics;
      const hdr = lab.engine.pipeline.hdr;
      if (quality === 'Low') await lab.treeOptions({ seed: 7742 });
      return { shared: stats.signature === signature, hdr, bulbs: stats.bulbs,
        regenerated: scene.decorations!.layout.signature !== signature &&
          scene.decorations!.layout.ornaments.every(item => scene.model!.attachments.includes(item.attachment)),
        error: lab.engine.renderer.gl.getError() };
    }, quality);
    expect(result).toMatchObject({ shared: true, hdr: quality !== 'Low', bulbs, error: 0 });
    if (quality === 'Low') expect(result.regenerated).toBe(true);
    expect(errors).toEqual([]);
  });
}

test('hiding decorations removes cached gift shadows from the winter framebuffer', async ({ page }) => {
  await page.setViewportSize({ width: 570, height: 420 });
  await page.goto('/?capture&scene=winter');
  await expect(page.locator('canvas')).toHaveAttribute('data-rendered', 'true', { timeout: 45_000 });
  const difference = await page.evaluate(async () => {
    const lab = window.renderLab!;
    const { gl } = lab.engine.renderer;
    const pixels = () => {
      lab.capture(1.25);
      const out = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
      gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, out);
      return out;
    };
    lab.settings({ decorationsEnabled: false });
    await lab.switchScene('winter');
    const clean = pixels();
    lab.settings({ decorationsEnabled: true });
    const decorated = pixels();
    lab.settings({ decorationsEnabled: false });
    const hidden = pixels();
    return {
      decorated: clean.reduce((total, value, i) => total + Number(Math.abs(value - decorated[i]) > 1), 0),
      hidden: clean.reduce((total, value, i) => total + Number(Math.abs(value - hidden[i]) > 1), 0),
    };
  });
  expect(difference.decorated).toBeGreaterThan(1000);
  expect(difference.hidden).toBe(0);
});

test('gift can be clicked, reversed, reopened and retained across WebGL restoration', async ({ page }) => {
  const errors = await winter(page);
  const target = await page.evaluate(() => {
    const lab = window.renderLab!;
    const decoration = (lab.engine.scenes.current as ChristmasTreeScene).decorations!;
    const gift = decoration.heroGift!;
    lab.camera('ribbon');
    const projected = gift.position.clone();
    projected.y += gift.size.y * 0.9;
    projected.project(lab.engine.camera.camera);
    const bounds = lab.engine.renderer.canvas.getBoundingClientRect();
    return { id: gift.id, x: bounds.left + (projected.x + 1) * bounds.width / 2,
      y: bounds.top + (1 - projected.y) * bounds.height / 2 };
  });
  await page.mouse.click(target.x, target.y);
  await expect(page.locator('#gift-greeting')).toBeVisible();
  const state = await page.evaluate(async id => {
    const lab = window.renderLab!;
    const { engine } = lab;
    const scene = engine.scenes.current as ChristmasTreeScene;
    lab.capture(1);
    const opening = scene.decorations!.statistics.giftStates[id];
    lab.gift(id);
    lab.capture(2);
    const closed = scene.decorations!.statistics.giftStates[id];
    lab.gift(id);
    lab.capture(3);
    const before = scene.decorations!.statistics;
    const { gl, canvas } = engine.renderer;
    const context = gl.getExtension('WEBGL_lose_context')!;
    await new Promise<void>(resolve => {
      canvas.addEventListener('webglcontextlost', () => setTimeout(() => context.restoreContext(), 650), { once: true });
      canvas.addEventListener('webglcontextrestored', () => resolve(), { once: true });
      context.loseContext();
    });
    lab.capture(3);
    const after = scene.decorations!.statistics;
    lab.settings({ decorationsEnabled: false });
    const hidden = scene.decorations!.statistics.pickables;
    await lab.switchScene('tree');
    return { opening, closed, before, after, hidden, formerPickables: [...scene.environment!.pickables()].length };
  }, target.id);
  expect(state.opening).toBe(1);
  expect(state.closed).toBe(0);
  expect(state.after.signature).toBe(state.before.signature);
  expect(state.after.giftStates[target.id]).toBe(1);
  expect(state.hidden).toBe(0);
  expect(state.formerPickables).toBe(0);
  expect(errors).toEqual([]);
});

test('decoration preference persists in portrait with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    if (!localStorage.getItem('merrychristmas.settings')) localStorage.setItem('merrychristmas.settings', '{"version":1,"quality":"Low"}');
  });
  await page.goto('/');
  await expect(page.locator('canvas')).toHaveAttribute('data-rendered', 'true', { timeout: 45_000 });
  await page.locator('#lab-panel > summary').click();
  await page.locator('[data-decoration-settings] > summary').click();
  await page.locator('[name=decorationTheme]').selectOption('Golden Elegance');
  await page.locator('[name=decorationsEnabled]').uncheck();
  await page.reload();
  await expect(page.locator('canvas')).toHaveAttribute('data-rendered', 'true', { timeout: 45_000 });
  await expect(page.locator('[name=decorationTheme]')).toHaveValue('Golden Elegance');
  await expect(page.locator('[name=decorationsEnabled]')).not.toBeChecked();
});
