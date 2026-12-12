import { expect, test, type Page } from '@playwright/test';
import type {} from '../../src/app/Application';
import type { ChristmasTreeScene } from '../../src/scene/tree/ChristmasTreeScene';
import type { Settings } from '../../src/settings/SettingsManager';

test.setTimeout(90_000);

async function open(page: Page, scene = 'lab', quality = 'High') {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.stack ?? error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' || /shader error|GL_INVALID|WebGL:\s*INVALID/i.test(message.text())) errors.push(message.text());
  });
  await page.setViewportSize({ width: 500, height: 380 });
  await page.goto('/?capture&scene=' + scene + '&quality=' + quality);
  await expect(page.locator('canvas')).toHaveAttribute('data-rendered', 'true', { timeout: 30_000 });
  return errors;
}

function pixels(page: Page, patch: Partial<Settings> = {}) {
  return page.evaluate((settings) => {
    const lab = window.renderLab!;
    lab.settings(settings);
    lab.capture(1.25);
    const { gl } = lab.engine.renderer;
    const w = Math.floor(gl.drawingBufferWidth / 2), h = Math.floor(gl.drawingBufferHeight / 2);
    const data = new Uint8Array(w * h * 4);
    gl.readPixels(w >> 1, h >> 1, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
    let hash = 2166136261;
    for (let i = 0; i < data.length; i += 4) {
      hash = Math.imul(hash ^ data[i], 16777619);
      hash = Math.imul(hash ^ data[i + 1], 16777619);
      hash = Math.imul(hash ^ data[i + 2], 16777619);
    }
    return { hash, ...lab.engine.pipeline.diagnostics };
  }, patch);
}

test('PBR views, lighting, AO, bloom, DOF and grading change framebuffer pixels', async ({ page }) => {
  const errors = await open(page);
  const beauty = await pixels(page);
  expect(beauty).toMatchObject({ hdr: true, bloom: true, ao: true, dof: false });
  expect((await pixels(page, { bloom: false })).hash).not.toBe(beauty.hash);
  expect((await pixels(page, { bloom: true, colorGrading: false })).hash).not.toBe(beauty.hash);
  const aoOff = await pixels(page, { colorGrading: true, ambientOcclusion: false });
  expect(aoOff.ao).toBe(false);
  expect(aoOff.hash).not.toBe(beauty.hash);
  const reducedAo = await pixels(page, { ambientOcclusion: true, aoDetail: 'Low' });
  expect(reducedAo.aoSamples).toBe(6);
  expect(reducedAo.hash).not.toBe(beauty.hash);
  const dof = await pixels(page, {
    ambientOcclusion: true, aoDetail: 'Preset', depthOfField: true, autoFocus: false, focusDistance: 0.3, aperture: 1, maxBlur: 18,
  });
  expect(dof.dof).toBe(true);
  expect(dof.focusDistance).toBeCloseTo(0.3, 6);
  expect(dof.hash).not.toBe(beauty.hash);
  const automatic = await pixels(page, { autoFocus: true });
  expect(automatic.focusDistance).toBeGreaterThan(5);
  const views = new Set<number>();
  for (const renderView of ['base-color', 'world-normal', 'roughness', 'depth', 'ao', 'shadow'] as const) {
    const result = await pixels(page, { renderView });
    expect(result.hash).not.toBe(beauty.hash);
    views.add(result.hash);
  }
  expect(views.size).toBe(6);
  expect((await pixels(page, { renderView: 'beauty', depthOfField: false })).hash).toBe(beauty.hash);

  const materials = () => page.evaluate(() => {
    const { scene } = window.renderLab!.engine.scenes.current!;
    return { environment: scene.environment?.name, intensity: scene.environmentIntensity };
  });
  expect((await materials()).environment).toBe('Winter sky PMREM');
  const golden = await pixels(page, { lightingPreset: 'Golden Christmas' });
  const review = await pixels(page, { lightingPreset: 'Neutral Material Review' });
  expect(review.hash).not.toBe(golden.hash);
  expect((await materials()).environment).toBe('Room PMREM');
  const noIbl = await pixels(page, { environmentIntensity: 0 });
  expect(noIbl.hash).not.toBe(review.hash);
  expect((await materials()).intensity).toBe(0);
  expect((await pixels(page, { postProcessing: false })).hdr).toBe(false);
  expect((await pixels(page, { postProcessing: true, antialiasing: false })).samples).toBe(0);
  expect(errors).toEqual([]);
});

test('foliage transmission shares material programs and the shadow map invalidates only when needed', async ({ page }) => {
  // Both attempts in Linux CI run 48984163581 exceeded 90 s in the second
  // phase. Budget a separate 90 s for the shadow sequence and regeneration.
  if (process.env.CI) test.setTimeout(180_000);
  const errors = await open(page, 'tree');
  await page.evaluate(() => window.renderLab!.camera('macro'));
  const on = await pixels(page, { lightingPreset: 'Moonlit Forest' });
  const countPrograms = () => page.evaluate(() => window.renderLab!.engine.renderer.three.info.programs!.length);
  const programs = await countPrograms();
  const off = await pixels(page, { foliageTransmission: false });
  expect(off.hash).not.toBe(on.hash);
  expect(await countPrograms()).toBe(programs);
  expect((await pixels(page, { foliageTransmission: true })).hash).toBe(on.hash);
  const states = await page.evaluate(async () => {
    const lab = window.renderLab!;
    const { camera } = lab.engine;
    const tree = lab.engine.scenes.current as ChristmasTreeScene;
    // Drain each submitted shadow pass before replacing its targets. On Windows
    // SwiftShader, queuing all passes and the replacement tree together exhausted
    // the test budget during the final evaluation.
    const { gl } = lab.engine.renderer;
    const pixel = new Uint8Array(4);
    const read = () => {
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      return tree.lighting.diagnostics();
    };
    lab.camera('three-quarter');
    const baseline = read();
    lab.capture(1.25);
    const pose = camera.state;
    camera.restore({ ...pose, position: [pose.position[0] + 0.002, pose.position[1], pose.position[2]] });
    lab.capture(1.25);
    const orbit = read();
    lab.camera('macro');
    const macro = read();
    lab.settings({ shadows: false });
    const disabled = read();
    lab.settings({ shadows: true });
    const enabled = read();
    await lab.treeOptions({ seed: 20261205 }, true);
    return { baseline, orbit, macro, disabled, enabled, changed: read() };
  });
  expect(states.baseline.shadows).toBe(true);
  expect(states.baseline.shadowDirty).toBe(false);
  expect(states.orbit.shadowUpdates).toBe(states.baseline.shadowUpdates);
  expect(states.macro.shadowUpdates).toBeGreaterThan(states.orbit.shadowUpdates);
  expect(states.disabled).toMatchObject({ shadows: false, shadowSize: 0 });
  expect(states.enabled.shadowUpdates).toBeGreaterThan(states.disabled.shadowUpdates);
  expect(states.changed.shadowUpdates).toBeGreaterThan(states.enabled.shadowUpdates);
  expect(errors).toEqual([]);
});

test('active depth effects survive DPR, scene replacement and real context loss without leaking targets', async ({ page }) => {
  const errors = await open(page);
  const settings = { depthOfField: true, ambientOcclusion: true, lightingPreset: 'Neutral Material Review' } as const;
  await pixels(page, settings);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 440, height: 520, deviceScaleFactor: 2, mobile: false });
  await expect(page.locator('canvas')).toHaveJSProperty('width', 880);
  const result = await page.evaluate(async () => {
    const lab = window.renderLab!;
    const { engine } = lab;
    const counts = () => {
      lab.capture(1.25);
      const { geometries, textures } = engine.statistics.snapshot();
      return [geometries, textures];
    };
    const initial = counts();
    for (const quality of ['Low', 'Medium', 'Ultra', 'High'] as const) {
      lab.settings({ quality });
      lab.capture(1.25);
    }
    await lab.switchScene('tree');
    await lab.switchScene('lab');
    lab.settings({ lightingPreset: 'Winter Night' });
    lab.settings({ lightingPreset: 'Neutral Material Review' });
    const finish = counts();
    const extension = engine.renderer.gl.getExtension('WEBGL_lose_context');
    if (!extension) throw new Error('WEBGL_lose_context required');
    engine.renderer.canvas.addEventListener('test-restore-context', () => extension.restoreContext(), { once: true });
    extension.loseContext();
    window.dispatchEvent(new Event('resize'));
    return { initial, finish };
  });
  expect(result.finish).toEqual(result.initial);
  await expect(page.getByRole('status')).toContainText('connection lost');
  await page.locator('canvas').dispatchEvent('test-restore-context');
  await expect(page.locator('canvas')).toHaveAttribute('data-rendered', 'true', { timeout: 30_000 });
  const resumed = await pixels(page);
  expect(resumed).toMatchObject({ hdr: true, ao: true, dof: true, bloom: true, fallback: false });
  expect(errors).toEqual([]);
});

test('an incomplete allocated HDR target falls back and can be re-enabled', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => {
    const { engine } = window.renderLab!;
    const gl = engine.renderer.gl;
    const check = gl.checkFramebufferStatus.bind(gl);
    gl.checkFramebufferStatus = (target) => {
      gl.checkFramebufferStatus = check;
      return target === gl.FRAMEBUFFER ? gl.FRAMEBUFFER_UNSUPPORTED : check(target);
    };
  });
  await page.setViewportSize({ width: 525, height: 395 });
  await expect.poll(async () => (await pixels(page)).fallback).toBe(true);
  expect((await pixels(page)).hdr).toBe(false);
  await pixels(page, { postProcessing: false });
  expect(await pixels(page, { postProcessing: true })).toMatchObject({ hdr: true, fallback: false });
  expect(errors).toEqual([]);
});

test('legacy settings, quiet tree redraw and capture storage isolation', async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('merrychristmas.settings')) {
      localStorage.setItem('merrychristmas.settings', JSON.stringify({ version: 1, quality: 'Low', exposure: 1.15, bloom: false, particlesEnabled: false }));
    }
    let draws = 0;
    const prototype = WebGL2RenderingContext.prototype;
    const draw = prototype.drawElementsInstanced;
    prototype.drawElementsInstanced = function (...args) { draws++; return draw.apply(this, args); };
    Object.defineProperty(window, 'm3DrawCount', { get: () => draws });
  });
  await page.setViewportSize({ width: 510, height: 390 });
  await page.goto('/?scene=tree');
  await expect(page.locator('canvas')).toHaveAttribute('data-rendered', 'true', { timeout: 30_000 });
  const draws = () => page.evaluate(() => Number(Reflect.get(window, 'm3DrawCount')));
  expect(await draws()).toBeGreaterThan(0);
  const previous = await draws();
  await page.evaluate(() => new Promise<void>((resolve) => {
    let frames = 8;
    const check = () => { if (--frames) requestAnimationFrame(check); else resolve(); };
    requestAnimationFrame(check);
  }));
  expect(await draws()).toBe(previous);
  await page.getByText('Rendering settings', { exact: true }).click();
  await expect(page.getByLabel('Exposure')).toHaveValue('1.15');
  const lighting = page.getByRole('combobox', { name: 'Lighting', exact: true });
  await lighting.selectOption('Golden Christmas');
  await expect.poll(draws).toBeGreaterThan(previous);
  await page.reload();
  await page.getByText('Rendering settings', { exact: true }).click();
  await expect(lighting).toHaveValue('Golden Christmas');
  await page.goto('/?capture&scene=tree&quality=Low');
  await expect(page.locator('canvas')).toHaveAttribute('data-rendered', 'true', { timeout: 30_000 });
  const stored = await page.evaluate(() => {
    window.renderLab!.settings({ lightingPreset: 'Moonlit Forest' });
    return JSON.parse(localStorage.getItem('merrychristmas.settings')!);
  });
  expect(stored).toMatchObject({ lightingPreset: 'Golden Christmas', exposure: 1.15, bloom: false });
});
