import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import type {} from '../../src/app/Application';
import { defaults, key } from '../../src/personalization/config';

test('saved settings, unlock order and recovery of a personalized square card', async ({ page }) => {
  test.setTimeout(180000);
  const data = { ...defaults, recipient: '雪花', pet: 'Luna', size: '1080x1080', layout: 'Minimal Gold',
    gifts: defaults.gifts.map((g, i) => ({ ...g, order: i + 1 })) };
  await page.addInitScript(({ key, data }) => {
    localStorage.setItem(key, JSON.stringify(data));
    localStorage.setItem('christmas.welcome', '1');
    localStorage.setItem('merrychristmas.settings', JSON.stringify({version:1, quality:'Low', reducedMotion:true}));
  }, { key, data });
  await page.setViewportSize({width:460,height:540});
  await page.goto('/');
  await page.waitForSelector('canvas[data-rendered]');
  await page.click('#explore');
  await expect(page.locator('#pet')).toContainText(data.pet);
  await page.click('#gift3');
  await expect(page.locator('#notice')).toContainText(data.gifts[0].name);
  await page.click('#gift');
  await page.click('#gift3');
  await expect(page.locator('#gift-greeting')).toContainText(data.gifts[1].title);
  await page.click('#card');
  await expect(page.locator('#proof')).toHaveAttribute('alt', /雪花/);
  await page.evaluate(() => {
    const canvas = document.querySelector('canvas')!;
    const ext = canvas.getContext('webgl2')!.getExtension('WEBGL_lose_context')!;
    canvas.addEventListener('webglcontextlost', () => setTimeout(() => ext.restoreContext(), 500), {once:true});
    return new Promise<void>(resolve => {
      canvas.addEventListener('webglcontextrestored', () => resolve(), {once:true});
      ext.loseContext();
    });
  });
  await page.waitForSelector('canvas[data-rendered]');
  const size = () => page.locator('canvas').evaluate(el => [el.width,el.height]);
  const before = await size();
  await page.evaluate(() => {
    const encode = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function(cb) {
      HTMLCanvasElement.prototype.toBlob = encode;
      cb(null);
    };
  });
  await page.click('#save-card');
  await expect(page.locator('#notice')).toContainText('Could not save');
  expect(await size()).toEqual(before);
  for(let i=0;i<2;i++) {
    const [download] = await Promise.all([page.waitForEvent('download'),page.click('#save-card')]);
    const bytes = await readFile(await download.path());
    expect([bytes.readUInt32BE(16),bytes.readUInt32BE(20)]).toEqual([1080,1080]);
    expect(await size()).toEqual(before);
  }
  await page.click('#return');
  await expect(page.locator('#proof')).not.toHaveAttribute('src',/.+/);
});
