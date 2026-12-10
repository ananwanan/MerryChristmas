import { expect, test, type Page } from '@playwright/test';
import type {} from '../../src/app/Application';
import type { Settings } from '../../src/settings/SettingsManager';
import type { ChristmasTreeScene } from '../../src/scene/tree/ChristmasTreeScene';

test.setTimeout(150_000);

async function open(page: Page, quality = 'High') {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' || /shader error|GL_INVALID|WebGL:\s*INVALID/i.test(message.text())) errors.push(message.text());
  });
  await page.setViewportSize({ width: 320, height: 230 });
  await page.goto('/?capture&scene=winter&decorations=off&quality=' + quality);
  await expect(page.locator('canvas')).toHaveAttribute('data-rendered', 'true', { timeout: 45_000 });
  return errors;
}

test('sky, forest, cottage, fog and light controls change framebuffer pixels', async ({ page }) => {
  const errors = await open(page);
  const changes = await page.evaluate(() => {
    const lab = window.renderLab!, { gl } = lab.engine.renderer;
    const take = () => {
      const pixels = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
      gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      return pixels;
    };
    const compare = (camera: string, off: Partial<Settings>, on: Partial<Settings>) => {
      lab.camera(camera);
      const a = take();
      lab.settings(off);
      const b = take();
      lab.settings(on);
      let changed = 0;
      for (let i = 0; i < a.length; i += 4) {
        if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 5) changed++;
      }
      return changed;
    };
    lab.settings({ particlesEnabled: false, postProcessing: false, shadows: false });
    lab.treeDebug({ wood: false, needles: false, snow: false });
    lab.capture(3.125);
    return {
      terrain: compare('terrain', { terrainEnabled: false }, { terrainEnabled: true }),
      forest: compare('forest', { forestEnabled: false }, { forestEnabled: true }),
      cottage: compare('cottage', { cottageEnabled: false }, { cottageEnabled: true }),
      windows: compare('window', { cottageLighting: false }, { cottageLighting: true }),
      smoke: compare('chimney', { chimneySmoke: false }, { chimneySmoke: true }),
      stars: compare('sky', { starsEnabled: false }, { starsEnabled: true }),
      moon: compare('moon', { moonEnabled: false }, { moonEnabled: true }),
      aurora: compare('aurora', { auroraEnabled: false }, { auroraEnabled: true }),
      clouds: compare('wide', { cloudEnabled: false }, { cloudEnabled: true }),
      fog: compare('wide', { fogDensity: 0 }, { fogDensity: 0.026 }),
      lamps: compare('path', { lanternsEnabled: false }, { lanternsEnabled: true }),
      error: gl.getError(),
    };
  });
  expect(changes).toMatchObject({ error: 0 });
  for (const [name, value] of Object.entries(changes)) if (name !== 'error') {
    expect(value, name + ' must change rendered pixels').toBeGreaterThan(10);
  }
  expect(errors).toEqual([]);
});

test('the four tiers keep one world layout and Low renders a complete portrait scene', async ({ page }) => {
  const errors = await open(page, 'Low');
  const states = await page.evaluate(async () => {
    const lab = window.renderLab!, { engine } = lab;
    const scene = engine.scenes.current as ChristmasTreeScene;
    const old = scene.environment!.layout;
    lab.treeDebug({ wood: false, needles: false, snow: false });
    const captures = [];
    for (const quality of ['Low', 'Medium', 'High', 'Ultra'] as const) {
      lab.settings({ quality });
      await lab.ready();
      lab.camera('forest');
      lab.capture(2);
      const near = scene.environment!.statistics;
      lab.camera('wide');
      lab.capture(2);
      captures.push({
        near, far: scene.environment!.statistics, same: old === scene.environment!.layout,
        hdr: engine.pipeline.hdr, batchCount: scene.particles.statistics.drawCalls, error: engine.renderer.gl.getError(),
      });
    }
    return captures;
  });
  expect(states.map(s => s.hdr)).toEqual([false, true, true, true]);
  expect(new Set(states.map(s => s.near.signature)).size).toBe(1);
  expect(states[0].near.forestLod[0]).toBe(0);
  expect(states[2].near.forestLod[0]).toBeGreaterThan(0);
  for (const state of states) {
    expect(state).toMatchObject({ same: true, batchCount: 5, error: 0 });
    expect(state.near.forestInstances).toBeGreaterThan(100);
    expect(state.near.forestLod).not.toEqual(state.far.forestLod);
  }
  await page.setViewportSize({ width: 360, height: 720 });
  const portrait = await page.evaluate(async () => {
    const lab = window.renderLab!, scene = lab.engine.scenes.current as ChristmasTreeScene;
    lab.settings({ quality: 'Low' });
    await lab.ready();
    lab.treeDebug({ wood: true, needles: true, snow: true });
    lab.camera('winter');
    lab.capture(2);
    const { gl } = lab.engine.renderer;
    const data = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
    gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, data);
    let warm = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] > data[i + 2] + 40) warm++;
    return { buffer: [gl.drawingBufferWidth, gl.drawingBufferHeight], warm, error: gl.getError(),
      cameras: Object.keys(scene.cameraProfile!.presets), pose: lab.engine.camera.state };
  });
  expect(portrait.buffer).toEqual([270, 540]);
  expect(portrait.warm).toBeGreaterThan(60);
  expect(portrait.cameras).toEqual(expect.arrayContaining(['three-quarter', 'winter', 'cottage', 'aurora', 'path', 'moon', 'cinematic']));
  expect(portrait.pose.position.every(Number.isFinite)).toBe(true);
  expect(portrait.error).toBe(0);
  expect(errors).toEqual([]);
});

test('snow uses world-space terrain and building heights while wind and smoke share a fixed clock', async ({ page }) => {
  const errors = await open(page, 'Low');
  const delta = await page.evaluate(() => {
    const lab = window.renderLab!, { engine } = lab, { gl } = engine.renderer;
    const scene = engine.scenes.current as ChristmasTreeScene;
    const take = (time: number) => {
      lab.capture(time);
      const out = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
      gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, out);
      return out;
    };
    const diff = (a: Uint8Array, b: Uint8Array) => {
      let changed = 0;
      for (let i = 0; i < a.length; i += 4) {
        if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 3) changed++;
      }
      return changed;
    };
    lab.settings({ starsEnabled: false, cloudEnabled: false, magicRibbonEnabled: false, sparklesEnabled: false });
    lab.camera('chimney');
    const first = take(5.5), other = take(2.1), repeated = take(5.5);
    lab.settings({ windStrength: 1.8 });
    const windy = take(5.5);
    const snow = scene.environment!.snow!;
    lab.settings({ windStrength: 0.55, snowEnabled: false, chimneySmoke: false });
    const still = take(5.5), stillOther = take(2.1);
    return { repeat: diff(first, repeated), motion: diff(first, other), wind: diff(first, windy),
      still: diff(still, stillOther), fade: diff(first, still), field: [snow.terrain, snow.cottage, snow.texture.image.width],
      error: gl.getError() };
  });
  expect(delta).toMatchObject({ repeat: 0, still: 0, field: [true, true, 192], error: 0 });
  expect(delta.fade).toBeGreaterThan(20);
  expect(delta.wind).toBeGreaterThan(20);
  expect(delta.motion).toBeGreaterThan(20);
  expect(errors).toEqual([]);
});

test('regeneration, scene swaps and context restore retain the world, camera and bounded registrations', async ({ page }) => {
  const errors = await open(page, 'Low');
  const cycle = await page.evaluate(async () => {
    const lab = window.renderLab!, { engine } = lab, { gl, three } = engine.renderer;
    const signature = () => (engine.scenes.current as ChristmasTreeScene).environment!.statistics.signature;
    const snap = () => {
      lab.capture(1.25);
      return { ...three.info.memory, signature: signature(), programs: three.info.programs?.length ?? 0,
        camera: engine.camera.state, error: gl.getError(), lost: gl.isContextLost() };
    };
    const start = snap();
    const scene = engine.scenes.current as ChristmasTreeScene;
    const reference = scene.environment!.layout;
    await lab.treeOptions({ seed: 5521 });
    const independent = scene.environment!.layout === reference;
    lab.environmentOptions({}, true);
    const deterministic = signature() === start.signature && reference !== scene.environment!.layout;
    lab.settings({ environmentSeed: 589, cottageEnabled: false, environmentEnabled: false });
    lab.settings({ environmentEnabled: true });
    const changed = signature();
    await lab.switchScene('lab');
    await lab.switchScene('winter');
    lab.settings({ environmentSeed: 128305, cottageEnabled: true });
    lab.camera('winter');
    const before = snap();
    gl.finish();
    return { start, before, independent, deterministic, changed };
  });
  const extension = await page.evaluateHandle(() => window.renderLab!.engine.renderer.gl.getExtension('WEBGL_lose_context')!);
  await extension.evaluate(value => value.loseContext());
  await expect(page.locator('#render-status')).toContainText('connection lost', { timeout: 25_000 });
  await extension.evaluate(value => value.restoreContext());
  await expect(page.locator('canvas')).toHaveAttribute('data-rendered', 'true', { timeout: 45_000 });
  await expect(page.locator('#render-status')).toBeHidden();
  const restored = await page.evaluate(() => {
    const { engine } = window.renderLab!;
    const { gl, three } = engine.renderer;
    const environment = (engine.scenes.current as ChristmasTreeScene).environment!;
    return { ...three.info.memory, signature: environment.statistics.signature, programs: three.info.programs?.length ?? 0,
      camera: engine.camera.state, error: gl.getError(), lost: gl.isContextLost() };
  });
  expect(cycle).toMatchObject({ independent: true, deterministic: true });
  expect(cycle.changed).not.toBe(cycle.start.signature);
  expect(restored).toMatchObject({
    signature: cycle.start.signature, error: 0, lost: false,
  });
  restored.camera.position.forEach((value, i) => expect(value).toBeCloseTo(cycle.before.camera.position[i], 5));
  expect(restored.geometries).toBeLessThanOrEqual(cycle.before.geometries);
  expect(restored.textures).toBeLessThanOrEqual(cycle.before.textures);
  expect(restored.programs).toBeLessThanOrEqual(cycle.before.programs);
  expect(errors).toEqual([]);
});

test('reduced motion freezes the production winter scene and keeps camera controls available', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('main')).toHaveAttribute('data-scene', 'winter');
  await expect(page.locator('canvas')).toHaveAttribute('data-rendered', 'true', { timeout: 45_000 });
  await page.locator('#lab-panel > summary').click();
  await page.locator('[name=debug]').check();
  await expect(page.locator('#statistics')).toContainText('Reduced motion');
  await expect(page.locator('#statistics')).toContainText('0.00 s');
  await page.locator('#lab-panel > summary').click();
  await page.locator('#tree-camera').selectOption('cottage');
  await expect(page.locator('#tree-camera')).toHaveValue('cottage');
});
