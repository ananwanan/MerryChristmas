import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import type {} from '../../src/app/Application';

test.setTimeout(150000);
const capture = '/?capture&scene=winter&quality=Low';
async function ready(page: Page, url = capture) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url);
  await expect(page.locator('canvas')).toHaveAttribute('data-rendered', 'true', {timeout:45000});
  await page.evaluate(() => window.renderLab?.ready());
}

test('welcome, dialog focus, clean screen and reduced motion preference', async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('merrychristmas.settings'))
      localStorage.setItem('merrychristmas.settings', JSON.stringify({version:1,quality:'Low'}));
  });
  await ready(page,'/');
  await page.click('#skip');
  await page.click('#help');
  await expect(page.locator('dialog button')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#help')).toBeFocused();
  await page.click('#hide');
  await expect(page.locator('.dock')).toBeHidden();
  await page.keyboard.press('h');
  await expect(page.locator('.dock')).toBeVisible();
  await page.click('#lab-panel > summary');
  await page.check('[name=reducedMotion]');
  await page.uncheck('[data-setting=snowEnabled]');
  await page.keyboard.press('Escape');
  await expect(page.locator('#lab-panel > summary')).toBeFocused();
  await page.reload();
  await expect(page.locator('main')).toHaveAttribute('data-reduced','');
  await expect(page.locator('.welcome')).toBeHidden();
  await page.click('#lab-panel > summary');
  await expect(page.locator('[data-setting=snowEnabled]')).not.toBeChecked();
  await page.click('#reset-settings');
  await expect(page.locator('[name=quality]')).toHaveValue('High');
  await expect(page.locator('[data-setting=snowEnabled]')).toBeChecked();
});

test('chapter navigation, greeting and photo return with one camera owner', async ({ page }) => {
  await ready(page);
  await page.click('#play-film');
  await page.click('[data-film=toggle]');
  await page.click('[data-film=next]');
  await expect(page.locator('#film output')).toContainText('0:10');
  await page.click('[data-film=previous]');
  await expect(page.locator('#film output')).toContainText('0:00');
  await page.click('[data-film=toggle]');
  await expect(page.locator('[data-film=toggle]')).toHaveText('Pause');
  await page.click('[data-film=exit]');
  await page.click('#card');
  await expect(page.locator('#postcard')).toBeVisible();
  await expect(page.locator('.film-bar')).toBeHidden();
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => window.renderLab!.engine.camera.controls.enabled)).toBe(true);
  await page.click('#photo');
  await page.click('#freeze');
  expect(await page.evaluate(() => window.renderLab!.engine.loop.time.timeScale)).toBe(0);
  await page.click('#back');
  expect(await page.evaluate(() => window.renderLab!.engine.loop.time.timeScale)).toBe(1);
});

test('PNG target pixels and renderer restoration after readback failure', async ({ page }) => {
  await ready(page);
  await page.click('#photo');
  const state = () => page.evaluate(() => {
    const {renderer,camera,loop,pipeline} = window.renderLab!.engine;
    return [renderer.width,renderer.height,camera.state,camera.camera.aspect,loop.time.elapsedTime,pipeline.hdr];
  });
  const before = await state();
  await page.selectOption('#size','1080x1920');
  await page.check('#letter');
  const [download] = await Promise.all([page.waitForEvent('download',{timeout:60000}),page.click('#save')]);
  const png = await readFile(await download.path());
  expect(png.subarray(1,4).toString()).toBe('PNG');
  expect([png.readUInt32BE(16),png.readUInt32BE(20)]).toEqual([1080,1920]);
  expect(await state()).toEqual(before);
  await page.evaluate(() => {
    const original = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function () {
      CanvasRenderingContext2D.prototype.drawImage = original;
      throw new Error('readback blocked');
    };
  });
  await page.click('#save');
  await expect(page.locator('#notice')).toContainText('Could not save');
  expect(await state()).toEqual(before);
  await page.click('#back');
  await expect(page.locator('#play-film')).toBeVisible();
});

test('fullscreen rejection and supported browser round trip', async ({ page }) => {
  await ready(page);
  if (await page.evaluate(() => document.fullscreenEnabled)) {
    await page.click('#full');
    await expect(page.locator('#full')).toHaveAttribute('aria-pressed','true');
    await page.click('#full');
    await expect(page.locator('#full')).toHaveAttribute('aria-pressed','false');
  }
  await page.evaluate(() => { document.querySelector('main')!.requestFullscreen = () => Promise.reject(); });
  await page.click('#full');
  await expect(page.locator('#notice')).toContainText('unavailable');
});

test('touch layout, cancellation, keyboard gifts and Coco', async ({ browser }) => {
  const page = await browser.newPage({ hasTouch:true, isMobile:true });
  await ready(page);
  for (const [width,height] of [[360,640],[640,360],[768,1024],[1024,768],[1366,768]]) {
    await page.setViewportSize({width,height});
    expect(await page.evaluate(() => Array.from(document.querySelectorAll('.dock button,.tools button,#tree-camera,#reset-camera'))
      .every(node => {
        const rect = node.getBoundingClientRect();
        return rect.left >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight &&
          document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2) === node;
      }))).toBe(true);
  }
  await page.setViewportSize({width:390,height:844});
  await page.tap('#explore');
  await page.focus('#gift');
  await page.keyboard.press('Enter');
  await expect(page.locator('#gift-greeting')).toBeVisible();
  await page.tap('#gift');
  await expect(page.locator('#gift-greeting')).toBeHidden();
  await page.tap('#pet');
  await expect(page.locator('#notice')).toContainText('Coco');
  const picks = await page.evaluate(() => {
    const canvas = document.querySelector('canvas')!;
    // Synthetic events have no browser-owned pointer capture.
    canvas.setPointerCapture = () => {};
    const scene = window.renderLab!.engine.scenes.current!;
    let count = 0;
    Object.assign(scene,{pick:()=>{count++; return 'gift-2';}});
    const fire = (type:string,id=1,x=150) => canvas.dispatchEvent(new PointerEvent(type,{
      pointerType:'touch',pointerId:id,isPrimary:id===1,clientX:x,clientY:400,bubbles:true,
    }));
    fire('pointerdown'); fire('pointercancel'); fire('pointerup');
    fire('pointerdown'); fire('pointerdown',2); fire('pointerup'); fire('pointerup',2);
    fire('pointerdown'); fire('pointermove',1,200); fire('pointerup');
    return count;
  });
  expect(picks).toBe(0);
  await page.close();
});

test('photo survives visibility and WebGL recovery, remount disposes handlers', async ({ page }) => {
  await ready(page);
  await page.click('#photo');
  await page.click('#freeze');
  await page.evaluate(async () => {
    const {engine} = window.renderLab!;
    for (const value of [true,false]) {
      Object.defineProperty(document,'hidden',{configurable:true,value});
      document.dispatchEvent(new Event('visibilitychange'));
    }
    const ext = engine.renderer.gl.getExtension('WEBGL_lose_context')!;
    const canvas = engine.renderer.canvas;
    await new Promise<void>(resolve => {
      canvas.addEventListener('webglcontextlost',()=>setTimeout(()=>ext.restoreContext(),400),{once:true});
      canvas.addEventListener('webglcontextrestored',()=>resolve(),{once:true});
      ext.loseContext();
    });
  });
  await expect(page.locator('canvas')).toHaveAttribute('data-rendered','true',{timeout:45000});
  await expect(page.locator('#freeze')).toHaveText('Resume');
  for (let i=0;i<2;i++) {
    await page.evaluate(async () => { window.renderLab!.remount(); await window.renderLab!.ready(); });
    await expect(page.locator('[data-setting=snowEnabled]')).toHaveCount(1);
    await page.click('#explore');
    await expect(page.locator('#gift')).toBeVisible();
  }
});
