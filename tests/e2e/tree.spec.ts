import { expect, test, type Page } from '@playwright/test';
import type {} from '../../src/app/Application';
import type { ChristmasTreeScene } from '../../src/scene/tree/ChristmasTreeScene';

test.setTimeout(90_000);

async function start(page: Page, quality: 'Low' | 'Medium' = 'Low') {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' || /shader error|GL_INVALID|WebGL:\s*INVALID/i.test(message.text())) errors.push(message.text());
  });
  await page.goto('/?capture&scene=tree&quality=' + quality);
  await expect(page.locator('canvas')).toHaveAttribute('data-rendered', 'true', { timeout: 30_000 });
  return errors;
}

test('regeneration, overlays and latest settings replace resources atomically', async ({ page }) => {
  await page.setViewportSize({ width: 480, height: 360 });
  const errors = await start(page);
  const measure = await page.evaluate(async () => {
    const lab = window.renderLab!;
    const { engine } = lab;
    const scene = engine.scenes.current as ChristmasTreeScene;
    lab.settings({ quality: 'Low' });
    await lab.ready();
    const snapshot = () => {
      lab.capture();
      const { geometries, textures } = engine.statistics.snapshot();
      return [geometries, textures];
    };
    const initial = snapshot();
    const original = scene.statistics!.signature;
    const pending = lab.treeOptions({ seed: 4, snowCoverage: 0, crownProfile: 'Classic' }, true);
    const visibleDuringBuild = scene.statistics!.signature;
    lab.settings({ quality: 'Medium' });
    lab.settings({ quality: 'Low' });
    await pending;
    const changed = scene.statistics!;
    const marks = [];
    for (const overlay of ['skeleton', 'bounds', 'crown', 'attachments', 'lod'] as const) {
      lab.treeDebug({ overlay, needles: false, snow: false });
      const stats = engine.statistics.snapshot();
      marks.push(stats.lines + stats.points);
    }
    lab.treeDebug({ overlay: 'none', needles: true, snow: true });
    await lab.treeOptions({ seed: 20261204, snowCoverage: 0.24, crownProfile: 'Natural' }, true);
    const finish = snapshot();
    const stable = scene.statistics!.signature;
    const abandoned = lab.treeOptions({ seed: 8 }, true).catch((error: DOMException) => error.name);
    await lab.switchScene('lab');
    const aborted = await abandoned;
    const labScene = engine.scenes.current!.id;
    await lab.switchScene('tree');
    return { initial, finish, original, stable, changed, visibleDuringBuild, marks, aborted, labScene, scene: engine.scenes.current!.id };
  });
  expect(measure.changed).toMatchObject({ seed: 4, quality: 'Low', snowPatches: 0 });
  expect(measure.changed.signature).not.toBe(measure.original);
  expect(measure.visibleDuringBuild).toBe(measure.original);
  expect(measure.stable).toBe(measure.original);
  expect(measure.marks.every((value) => value > 0)).toBe(true);
  expect(measure.finish).toEqual(measure.initial);
  expect(measure.aborted).toBe('AbortError');
  expect(measure.labScene).toBe('lab');
  expect(measure.scene).toBe('tree');
  expect(errors).toEqual([]);
});

test('four tiers, distance LOD and eight camera presets are rendered', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 500 });
  const errors = await start(page);
  const results = await page.evaluate(async () => {
    const lab = window.renderLab!;
    const scene = lab.engine.scenes.current as ChristmasTreeScene;
    const tiers = [];
    for (const quality of ['Low', 'Medium', 'High', 'Ultra'] as const) {
      lab.settings({ quality });
      await lab.ready();
      lab.capture();
      tiers.push({ ...scene.statistics!, calls: lab.engine.statistics.snapshot().calls });
    }
    const poses = ['front', 'three-quarter', 'back', 'top', 'trunk', 'branch', 'macro', 'snow'].map((preset) => {
      lab.camera(preset);
      return lab.engine.camera.state.position.join(',');
    });
    lab.camera('macro');
    const near = scene.statistics!.closeBatches;
    lab.camera('three-quarter');
    lab.engine.camera.controls.dollyOut(0.75);
    lab.capture();
    return { tiers, poses, near, far: scene.statistics!.farBatches };
  });
  expect(new Set(results.poses).size).toBe(8);
  expect(results.near).toBeGreaterThan(0);
  expect(results.far).toBeGreaterThan(0);
  expect(results.tiers.map((tier) => tier.quality)).toEqual(['Low', 'Medium', 'High', 'Ultra']);
  for (let i = 0; i < results.tiers.length; i++) {
    const tier = results.tiers[i];
    expect(tier.calls).toBeGreaterThan(0);
    expect(tier.renderedNeedles).toBeGreaterThan(0);
    expect(tier.primary).toBe(results.tiers[0].primary);
    if (i > 0) expect(tier.generatedNeedles).toBeGreaterThan(results.tiers[i - 1].generatedNeedles);
  }
  expect(errors).toEqual([]);
});

test('tree buffers and the current pose survive real WebGL context loss', async ({ page }) => {
  const errors = await start(page);
  const before = await page.evaluate(() => {
    const lab = window.renderLab!;
    const { engine } = lab;
    lab.camera('snow');
    const extension = engine.renderer.gl.getExtension('WEBGL_lose_context');
    if (!extension) return null;
    const original = { camera: engine.camera.state.position, signature: (engine.scenes.current as ChristmasTreeScene).model!.signature };
    // Restore only after the loss announcement has actually been observed by the test.
    Object.assign(window, { restoreTreeContext: () => extension.restoreContext() });
    extension.loseContext();
    return original;
  });
  test.skip(!before, 'WEBGL_lose_context unavailable');
  await expect(page.getByRole('status')).toContainText('connection lost', { timeout: 5000 });
  await page.evaluate(() => Reflect.get(window, 'restoreTreeContext')());
  await expect(page.locator('canvas')).toHaveAttribute('data-rendered', 'true', { timeout: 30_000 });
  await expect(page.getByRole('status')).toBeHidden();
  const after = await page.evaluate(() => {
    const { engine } = window.renderLab!;
    return { camera: engine.camera.state.position, signature: (engine.scenes.current as ChristmasTreeScene).model!.signature, calls: engine.statistics.snapshot().calls };
  });
  expect(after.signature).toBe(before!.signature);
  expect(after.calls).toBeGreaterThan(0);
  for (const [i, value] of after.camera.entries()) expect(value).toBeCloseTo(before!.camera[i], 7);
  expect(errors).toEqual([]);
});

test('portrait framing fits the entire tree and controls apply seed, crown and snow', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
  });
  try {
    const page = await context.newPage();
    const errors = await start(page, 'Medium');
    await page.getByText('Rendering settings', { exact: true }).click();
    await page.getByLabel(/^Quality/).selectOption('Medium');
    await page.getByLabel('Seed', { exact: true }).fill('13');
    await page.getByLabel(/^Crown/).selectOption('Slender');
    await page.getByLabel(/^Snow/).selectOption('0.52');
    await page.getByRole('button', { name: 'Regenerate tree' }).click();
    await page.evaluate(() => window.renderLab!.ready());
    await page.getByText('Rendering settings', { exact: true }).click();
    await page.getByLabel('Camera view').selectOption('front');
    await page.getByRole('button', { name: 'Reset view' }).click();
    await expect(page.getByLabel('Camera view')).toHaveValue('three-quarter');
    const result = await page.evaluate(() => {
      const { engine } = window.renderLab!;
      const scene = engine.scenes.current as ChristmasTreeScene;
      const { min, max } = scene.bounds!;
      const testPoint = min.clone();
      const points = [];
      for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
        points.push(testPoint.set(x, y, z).project(engine.camera.camera).toArray());
      }
      return { points, width: engine.renderer.gl.drawingBufferWidth, config: scene.model!.config };
    });
    expect(result.config).toMatchObject({ seed: 13, crownProfile: 'Slender', snowCoverage: 0.52, quality: 'Medium' });
    expect(result.width).toBe(585);
    expect(result.points.every(([x, y, z]) => [x, y, z].every((v) => Math.abs(v) < 1))).toBe(true);
    expect(errors).toEqual([]);
  } finally { await context.close(); }
});
