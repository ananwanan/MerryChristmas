import { expect, test } from '@playwright/test';

test('fixed film capture restores the same pose and releases the camera on scene change', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 560, height: 400 });
  await page.goto('/?capture&scene=winter&quality=Low&coco=off');
  await expect(page.locator('canvas')).toHaveAttribute('data-rendered', 'true', { timeout: 45_000 });
  await page.getByRole('button', { name: 'Play Film' }).click();
  await page.getByRole('button', { name: 'Skip Intro' }).click();
  await expect(page.locator('#film output')).toContainText('The Christmas Tree Awakens');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const snapshots = await page.evaluate(() => {
    const { film } = window.renderLab!;
    film.capture(53);
    const first = film.state();
    film.capture(90);
    film.capture(53);
    return [first, film.state()];
  });
  expect(snapshots[0]).toEqual(snapshots[1]);
  await page.evaluate(async () => {
    const lab = window.renderLab!;
    lab.settings({ quality: 'Medium' });
    await lab.ready();
  });
  expect(await page.evaluate(() => window.renderLab!.engine.camera.mode)).toBe('Cinematic');
  if (await page.evaluate(() => document.fullscreenEnabled)) {
    await page.getByRole('button', { name: 'Fullscreen' }).click();
    await expect.poll(() => page.evaluate(() => document.fullscreenElement?.tagName)).toBe('MAIN');
    await page.getByRole('button', { name: 'Fullscreen' }).click();
    await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBeNull();
  }
  await page.locator('input[aria-label="Film timeline"]').focus();
  await page.keyboard.press('Home');
  await expect(page.locator('#film output')).toContainText('0:00 / 1:30');
  await page.getByRole('button', { name: 'Greeting Card' }).click();
  await expect(page.locator('#film output')).toContainText('1:30 / 1:30');
  await page.evaluate(() => {
    const lab = window.renderLab!;
    lab.film.capture(89.5);
    lab.engine.film.timeline.playbackRate = 16;
    lab.engine.film.timeline.play();
    lab.engine.step();
    lab.engine.step();
  });
  await expect(page.getByRole('button', { name: 'Replay', exact: true })).toBeVisible();
  await page.evaluate(() => window.renderLab!.switchScene('lab'));
  await expect(page.locator('#film')).toBeHidden();
  expect(await page.evaluate(() => window.renderLab!.engine.camera.mode)).toBe('Explore');
});

test('film pauses with page visibility and stays deterministic after context restore', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 640 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?capture&scene=winter&quality=Low');
  await expect(page.locator('canvas')).toHaveAttribute('data-rendered', 'true', { timeout: 45_000 });
  const restored = await page.evaluate(async () => {
    const lab = window.renderLab!;
    await lab.ready();
    lab.film.capture(74);
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const { engine } = lab;
    const extension = engine.renderer.gl.getExtension('WEBGL_lose_context');
    if (!extension) return;
    const before = lab.film.state();
    engine.renderer.canvas.addEventListener('webglcontextlost', () => {
      setTimeout(() => extension.restoreContext(), 450);
    }, { once: true });
    const restored = new Promise(resolve => engine.renderer.canvas.addEventListener('webglcontextrestored', resolve, { once: true }));
    extension.loseContext();
    await restored;
    await lab.ready();
    return before;
  });
  test.skip(!restored, 'WEBGL_lose_context unavailable');
  await expect(page.locator('canvas')).toHaveAttribute('data-rendered', 'true', { timeout: 45_000 });
  expect(await page.evaluate(() => window.renderLab!.film.state())).toEqual(restored);
  const pause = await page.evaluate(() => {
    const lab = window.renderLab!;
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    lab.film.play();
    return lab.engine.loop.time.paused;
  });
  expect(pause).toBe(true);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    document.dispatchEvent(new Event('visibilitychange'));
    Reflect.deleteProperty(document, 'hidden');
  });
  await expect.poll(() => page.evaluate(() => window.renderLab!.engine.film.timeline.time)).toBeGreaterThan(74);
  const box = (await page.locator('canvas').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 30, box.y + box.height / 3, { steps: 3 });
  await page.mouse.up();
  await expect(page.locator('#film')).toBeHidden();
});
