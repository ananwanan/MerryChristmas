import { expect, test, type Page } from '@playwright/test';
import type {} from '../../src/app/Application';
import type { ChristmasTreeScene } from '../../src/scene/tree/ChristmasTreeScene';
import type { Mesh, ShaderMaterial } from 'three';

test.setTimeout(120_000);

async function open(page: Page, quality = 'Low') {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' || /shader error|GL_INVALID|WebGL:\s*INVALID/i.test(message.text())) errors.push(message.text());
  });
  await page.setViewportSize({ width: 480, height: 360 });
  await page.goto('/?capture&scene=tree&quality=' + quality);
  await expect(page.locator('canvas')).toHaveAttribute('data-rendered', 'true', { timeout: 35_000 });
  return errors;
}

test('all emitters affect real pixels and capture seeks are independent of frame order', async ({ page }) => {
  const errors = await open(page);
  const result = await page.evaluate(() => {
    const lab = window.renderLab!;
    const { gl } = lab.engine.renderer;
    const scene = lab.engine.scenes.current as ChristmasTreeScene;
    const take = (seconds: number) => {
      lab.capture(seconds);
      const data = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
      gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, data);
      return data;
    };
    const diff = (a: Uint8Array, b: Uint8Array) => {
      let changed = 0;
      for (let i = 0; i < a.length; i += 4) {
        if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 3) changed++;
      }
      return changed;
    };
    const first = take(1.25);
    const other = take(7.625);
    const repeated = take(1.25);
    lab.settings({ magicRibbonEnabled: false, sparklesEnabled: false, snowEnabled: false });
    const off = take(1.25);
    const empty = scene.particles.statistics;
    const offCalls = lab.engine.statistics.snapshot().calls;
    lab.settings({ magicRibbonEnabled: true });
    const ribbon = take(1.25);
    const ribbonCalls = lab.engine.statistics.snapshot().calls;
    const material = (scene.scene.getObjectByName('Particles: ribbon') as Mesh<never, ShaderMaterial>).material;
    material.depthTest = false;
    const unrestricted = take(1.25);
    material.depthTest = true;
    lab.settings({ magicRibbonEnabled: false, sparklesEnabled: true });
    const sparkles = take(1.25);
    lab.settings({ sparklesEnabled: false, snowEnabled: true });
    const snow = take(1.25);
    lab.settings({ windStrength: 0 });
    const calm = take(5.5);
    lab.settings({ windStrength: 1.55 });
    const windChange = diff(calm, take(5.5));
    lab.settings({ windStrength: 0.55 });
    const debugChanges = (['color', 'alpha', 'depth'] as const).map((particleView) => {
      lab.settings({ debug: true, particleView });
      return diff(snow, take(1.25));
    });
    lab.settings({ debug: false });
    lab.capture(Number.MAX_VALUE);
    const overflow = scene.particles.statistics.time;
    return { debugChanges, windChange, overflow,
      repeat: diff(first, repeated), motion: diff(first, other), effects: [ribbon, sparkles, snow].map((p) => diff(off, p)),
      occlusion: diff(ribbon, unrestricted), offCalls, ribbonCalls, empty, continuous: scene.continuous,
      hdr: lab.engine.pipeline.hdr, error: gl.getError(), particleVisible: scene.particles.statistics.visible,
    };
  });
  expect(result.repeat).toBe(0);
  expect(result.motion).toBeGreaterThan(50);
  for (const effect of result.effects) expect(effect).toBeGreaterThan(10);
  expect(result.occlusion).toBeGreaterThan(10);
  expect(result.debugChanges.every((count) => count > 10)).toBe(true);
  expect(result.overflow).toBe(0);
  expect(result.windChange).toBeGreaterThan(10);
  expect(result.ribbonCalls - result.offCalls).toBe(1);
  expect(result.empty).toMatchObject({ drawCalls: 0, active: false, state: 'Disabled' });
  expect(result).toMatchObject({ continuous: true, hdr: false, error: 0, particleVisible: null });
  expect(errors).toEqual([]);
});

test('HDR, bloom, AO, DOF, quality and an incomplete HDR target retain particle rendering', async ({ page }) => {
  const errors = await open(page, 'High');
  const actual = await page.evaluate(async () => {
    const lab = window.renderLab!;
    const { engine } = lab;
    const gl = engine.renderer.gl;
    const scene = engine.scenes.current as ChristmasTreeScene;
    const state = () => ({
      ...engine.pipeline.diagnostics, draws: scene.particles.statistics.drawCalls, stablePath: scene.particles.ribbon === path,
      quality: scene.particles.statistics.quality, error: gl.getError(),
    });
    const path = scene.particles.ribbon;
    lab.camera('branch');
    lab.settings({ depthOfField: true, autoFocus: false, focusDistance: 0.82 });
    lab.capture(1.25);
    const high = state();
    const shadows = scene.lighting.diagnostics().shadowUpdates;
    lab.capture(4.75);
    const particleShadowUpdates = scene.lighting.diagnostics().shadowUpdates - shadows;
    lab.settings({ bloom: false, ambientOcclusion: false, antialiasing: false });
    lab.capture(1.25);
    const bare = state();
    lab.settings({ postProcessing: false });
    const check = gl.checkFramebufferStatus.bind(gl);
    gl.checkFramebufferStatus = (target) => {
      gl.checkFramebufferStatus = check;
      return target === gl.FRAMEBUFFER ? gl.FRAMEBUFFER_UNSUPPORTED : check(target);
    };
    lab.settings({ postProcessing: true });
    const fallback = state();
    const changed = [];
    for (const quality of ['Low', 'Medium', 'Ultra'] as const) {
      lab.settings({ postProcessing: false, quality });
      await lab.ready();
      lab.capture(1.25);
      changed.push(state());
    }
    lab.settings({ postProcessing: true, debug: true, particleView: 'depth' });
    lab.capture(1.25);
    const debug = state();
    return { high, bare, fallback, changed, debug, particleShadowUpdates };
  });
  expect(actual.high).toMatchObject({ hdr: true, ao: true, bloom: true, dof: true, draws: 5, error: 0 });
  expect(actual.bare).toMatchObject({ hdr: true, ao: false, bloom: false, dof: true, samples: 0, draws: 5, error: 0 });
  expect(actual.fallback).toMatchObject({ hdr: false, fallback: true, draws: 5, error: 0 });
  expect(actual.changed.map(({ quality }) => quality)).toEqual(['Low', 'Medium', 'Ultra']);
  for (const state of [...actual.changed, actual.debug]) expect(state).toMatchObject({ stablePath: true, error: 0, draws: 5 });
  expect(actual.debug.hdr).toBe(true);
  expect(actual.particleShadowUpdates).toBe(0);
  expect(errors).toEqual([]);
});

test('the single clock supports pause, seek, step, visibility pause and resume', async ({ page }) => {
  const errors = await open(page);
  const state = () => page.evaluate(() => {
    const { engine } = window.renderLab!;
    return { elapsed: engine.loop.time.elapsedTime, paused: engine.loop.time.paused,
      particleTime: (engine.scenes.current as ChristmasTreeScene).particles.statistics.time };
  });
  await page.evaluate(() => window.renderLab!.capture(4.5));
  expect(await state()).toEqual({ elapsed: 4.5, paused: true, particleTime: 4.5 });
  await page.evaluate(() => window.renderLab!.engine.step());
  const stepped = await state();
  expect(stepped.particleTime).toBeCloseTo(4.5 + 1 / 60, 8);
  await page.evaluate(() => window.renderLab!.engine.resume('capture'));
  await expect.poll(async () => (await state()).elapsed).toBeGreaterThan(stepped.elapsed);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const hidden = await state();
  expect(hidden.paused).toBe(true);
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  expect(await state()).toEqual(hidden);
  const returned = await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    const time = window.renderLab!.engine.loop.time;
    return new Promise<{ elapsed: number; delta: number }>((resolve) =>
      requestAnimationFrame(() => resolve({ elapsed: time.elapsedTime, delta: time.deltaTime })));
  });
  expect(returned).toEqual({ elapsed: hidden.elapsed, delta: 0 });
  expect(errors).toEqual([]);
});

test('worker swaps, debug overlays, true context recovery and remount release particle resources', async ({ page }) => {
  const errors = await open(page);
  const result = await page.evaluate(async () => {
    const lab = window.renderLab!;
    const { engine } = lab;
    const scene = engine.scenes.current as ChristmasTreeScene;
    const snapshots = () => {
      lab.capture(6.5);
      return { ...engine.renderer.three.info.memory, programs: engine.renderer.three.info.programs!.length };
    };
    const oldPath = scene.particles.ribbon;
    const pending = lab.treeOptions({ seed: 25, crownProfile: 'Slender' }, true);
    const stayed = oldPath === scene.particles.ribbon;
    await lab.treeOptions({ seed: 12, crownProfile: 'Classic' });
    await pending;
    const replaced = oldPath !== scene.particles.ribbon && scene.model!.config.seed === 12;
    const path = scene.particles.ribbon;
    await lab.treeOptions({ snowCoverage: 0.52 });
    const reused = scene.particles.ribbon === path;
    const initial = snapshots();
    lab.settings({ debug: true, particleView: 'volumes' });
    const shown = engine.statistics.snapshot().lines;
    lab.settings({ debug: false });
    const hidden = snapshots();
    lab.capture(6.5);
    const canvas = engine.renderer.canvas;
    const gl = engine.renderer.gl;
    const extension = gl.getExtension('WEBGL_lose_context')!;
    const context = await new Promise<{ state: string; restored: number }>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Context did not restore')), 25_000);
      let state = '';
      canvas.addEventListener('webglcontextlost', () => {
        state = scene.particles.statistics.state;
        setTimeout(() => extension.restoreContext(), 500);
      }, { once: true });
      canvas.addEventListener('webglcontextrestored', () => {
        clearTimeout(timeout);
        resolve({ state, restored: scene.particles.statistics.time });
      }, { once: true });
      extension.loseContext();
    });
    const restored = snapshots();
    await lab.switchScene('lab');
    await lab.switchScene('tree');
    const switched = snapshots();
    lab.remount();
    await window.renderLab!.ready();
    return { stayed, replaced, reused, initial, shown, hidden, context, restored, switched,
      remounted: (window.renderLab!.engine.scenes.current as ChristmasTreeScene).particles.statistics.drawCalls, glError: gl.getError() };
  });
  expect(result).toMatchObject({ stayed: true, replaced: true, reused: true, remounted: 5, glError: 0 });
  expect(result.shown).toBeGreaterThan(0);
  expect(result.hidden).toEqual(result.initial);
  expect(result.restored).toEqual(result.initial);
  expect(result.switched.geometries).toBe(result.initial.geometries);
  expect(result.context).toEqual({ state: 'Context lost', restored: 6.5 });
  expect(errors).toEqual([]);
});

test('legacy storage gains particle defaults, controls persist, and disabled or reduced motion stays quiet', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    if (!localStorage.getItem('merrychristmas.settings')) {
      localStorage.setItem('merrychristmas.settings', JSON.stringify({ version: 1, quality: 'Low', exposure: 1.15 }));
    }
    const prototype = WebGL2RenderingContext.prototype;
    const draw = prototype.drawElementsInstanced;
    let frames = 0;
    prototype.drawElementsInstanced = function (...args) { frames++; return draw.apply(this, args); };
    Object.defineProperty(window, 'particleTestDraws', { get: () => frames });
  });
  await page.setViewportSize({ width: 480, height: 360 });
  await page.goto('/?scene=tree');
  await expect(page.locator('canvas')).toHaveAttribute('data-rendered', 'true', { timeout: 35_000 });
  const sample = () => page.evaluate(() => new Promise<number>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() =>
    resolve(Reflect.get(window, 'particleTestDraws'))))));
  const reduced = await sample();
  expect(await sample()).toBe(reduced);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect.poll(sample).toBeGreaterThan(reduced);
  await page.getByText('Rendering settings', { exact: true }).click();
  const master = page.getByLabel('Enable particles');
  await expect(master).toBeChecked();
  await expect(page.getByLabel('Exposure')).toHaveValue('1.15');
  await page.getByLabel('Magic ribbon').uncheck();
  await page.getByLabel('Falling snow', { exact: true }).uncheck();
  await page.getByLabel('Sparkles', { exact: true }).uncheck();
  const quiet = await sample();
  expect(await sample()).toBe(quiet);
  await master.uncheck();
  await page.reload();
  await page.getByText('Rendering settings', { exact: true }).click();
  await expect(master).not.toBeChecked();
  await expect(page.getByLabel('Magic ribbon')).not.toBeChecked();
  await page.getByRole('button', { name: 'Restore defaults' }).click();
  await expect(master).toBeChecked();
  await expect(page.getByLabel('Magic ribbon')).toBeChecked();
});
