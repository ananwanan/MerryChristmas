import { expect, test } from '@playwright/test';

for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
  test(`renders the production build at ${viewport.width}px`, async ({ page }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize(viewport);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Merry Christmas' })).toBeVisible();
    const canvas = page.locator('canvas');
    await expect(canvas).toHaveAttribute('data-rendered', 'true', { timeout: 30_000 });
    await expect(page.getByRole('status')).toBeHidden();
    const drawing = await canvas.evaluate((element: HTMLCanvasElement) => {
      const gl = element.getContext('webgl2')!;
      const debug = gl.getExtension('WEBGL_debug_renderer_info');
      return {
        width: gl.drawingBufferWidth,
        renderer: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : 'N/A',
      };
    });
    expect(drawing.width).toBe(viewport.width);
    console.log(`WebGL renderer: ${drawing.renderer}`);
    await page.screenshot({ path: testInfo.outputPath('foundation.png') });
    await page.setViewportSize({ ...viewport, width: viewport.width - 40 });
    await expect(canvas).toHaveJSProperty('width', viewport.width - 40);
    expect(errors).toEqual([]);
  });
}

test('presents a readable fallback without WebGL 2', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { value: () => null });
  });
  await page.goto('/');
  await expect(page.getByRole('status')).toContainText('WebGL 2');
  await expect(page.locator('canvas')).toBeHidden();
});
