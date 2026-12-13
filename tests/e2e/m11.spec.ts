import { test, expect } from '@playwright/test';
import { defaults, key } from '../../src/personalization/config';
import type {} from '../../src/app/Application';

test.setTimeout(180000);
test('mobile keyboard, preview, safe import, gifts, reduced film seeking and clearing', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?capture&scene=winter&quality=Low');
  await page.waitForSelector('canvas[data-rendered]');
  await page.evaluate(() => window.renderLab!.ready());
  await page.evaluate(() => window.renderLab!.settings({ reducedMotion: true }));
  const launch = page.locator('#personalize');
  await launch.press('Enter');
  const pet = page.locator('[data-edit=pet]');
  const preview = page.locator('#personal img');
  await expect(preview).toHaveAttribute('src', /^data:image/);
  const first = await preview.getAttribute('src');
  await pet.fill('可可');
  await expect.poll(() => preview.getAttribute('src')).not.toBe(first);
  expect(await page.locator('#personal').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(launch).toBeFocused();
  await expect(page.locator('#pet')).toContainText('Coco');
  await launch.click();
  const upload = (data: string) =>
    page
      .locator('#personal input[type=file]')
      .setInputFiles({ name: 'test.json', mimeType: 'application/json', buffer: Buffer.from(data) });
  await upload('{');
  await expect(page.locator('#personal output')).toContainText('Invalid');
  await expect(pet).toHaveValue('Coco');
  const config = {
    ...defaults,
    pet: '小雪',
    theme: 'Silent Night',
    title: '<img src=x>',
    ending: '星光与雪',
    size: '1080x1080',
  };
  await upload(JSON.stringify(config));
  await expect(pet).toHaveValue('小雪');
  await page.getByText('Save & apply', { exact: true }).click();
  expect(await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!), key)).toEqual(config);
  await page.click('#explore');
  await expect(page.locator('#pet')).toContainText('小雪');
  for (const [i, id] of ['#gift', '#gift3', '#gift4'].entries()) {
    await page.locator(id).press('Enter');
    await expect(page.locator('#gift-greeting')).toContainText(config.gifts[i].body);
    await page.locator(id).press('Enter');
    await expect(page.locator('#gift-greeting')).toBeHidden();
  }
  const greeting = page.locator('.film-greeting');
  for (const time of [90, 54, 70, 3, 90]) {
    await page.evaluate((t) => window.renderLab!.film.capture(t), time);
    await expect(greeting.locator('img')).toHaveCount(0);
    if (time === 90) {
      await expect(greeting).toContainText(config.ending);
      await expect(greeting).toContainText(config.pet);
      await expect(greeting).toHaveCSS('opacity', '1');
    } else await expect(greeting).not.toContainText(config.ending);
  }
  await page.click('[data-film=exit]');
  await launch.click();
  page.once('dialog', (d) => d.accept());
  await page.getByText('Clear local data', { exact: true }).click();
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBeNull();
});
