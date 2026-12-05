import { mkdir } from 'node:fs/promises';
import { validateHardware } from './m6-hardware-validation.mjs';
import { withEvidence, fixedTime, requireHardware } from './render-evidence-shared.mjs';

const hardware = process.argv.includes('--hardware');
const headroom = process.argv.includes('--headroom');
const stabilityOnly = process.argv.includes('--stability-only');
const review = process.argv.includes('--gpu-review') || hardware;
await mkdir('docs/screenshots', { recursive: true });
await withEvidence({ port: 4186, gpu: review, gpuArgs: headroom ? ['--disable-frame-rate-limit'] : [], async run({ open, browser, errors, platform }) {
  if (hardware) {
    await validateHardware({ browser, errors, platform, headroom, stabilityOnly });
    return;
  }
  const { page, context } = await open({ width: 1280, height: 800 }, false, 'winter');
  const capture = async (name, camera, settings = {}) => {
    await page.evaluate(async ({ camera, settings, fixedTime }) => {
      const lab = window.renderLab;
      lab.settings(settings);
      await lab.ready();
      lab.camera(camera);
      lab.capture(fixedTime);
    }, { camera, settings, fixedTime });
    await page.locator('canvas').screenshot({ path: 'docs/screenshots/m6-' + name + '.png' });
  };
  console.log(await page.evaluate(() => {
    const { engine } = window.renderLab;
    return { renderer: engine.renderer.capabilities, decorations: engine.scenes.current.decorations.statistics };
  }));
  if (review) requireHardware(await page.evaluate(() => window.renderLab.engine.renderer.capabilities));
  await capture('overview', 'decorated');
  await capture('ornament-macro', 'ornament');
  await capture('star-front', 'star-front');
  await capture('gifts', 'gifts');
  await capture('ribbon-macro', 'ribbon');
  if (!process.argv.includes('--quick')) {
    for (const quality of ['Low', 'Medium', 'High', 'Ultra']) await capture(quality.toLowerCase(), 'winter', { quality });
    for (const theme of ['Classic Christmas', 'Golden Elegance', 'Winter Wonderland', 'Colorful Christmas']) {
      await capture(theme.toLowerCase().replaceAll(' ', '-'), 'decorated', { quality: 'High', decorationTheme: theme });
    }
    await capture('decorations-off', 'winter', { decorationsEnabled: false });
    await capture('decorations-on', 'winter', { decorationsEnabled: true, decorationTheme: 'Classic Christmas' });
    for (const [name, preset] of Object.entries({
      'red-glass': 'glass', 'gold-metal': 'gold', 'silver-reflection': 'silver', 'ornament-pattern': 'pattern',
      'fairy-light-detail': 'lights', 'star-side': 'star-side', 'star-back': 'star-back', snowman: 'snowman', props: 'props',
    })) await capture(name, preset);
    await capture('star-bloom-off', 'star-front', { bloom: false });
    await capture('star-bloom-on', 'star-front', { bloom: true });
    await capture('lighting-off', 'lights', { fairyLightsEnabled: false });
    await capture('lighting-on', 'lights', { fairyLightsEnabled: true });
    await capture('attachments-debug', 'ornament', { debug: true, decorationBounds: true });
    await page.evaluate(() => {
      const lab = window.renderLab;
      lab.capture(0);
      const id = lab.engine.scenes.current.decorations.heroGift.id;
      lab.gift(id);
    });
    await capture('gift-open', 'open-gift', { debug: false, decorationBounds: false });
    const mobile = await open({ width: 390, height: 844 }, true, 'winter');
    await mobile.page.evaluate(async () => {
      window.renderLab.settings({ quality: 'Low' });
      await window.renderLab.ready();
      window.renderLab.capture(1.25);
    });
    await mobile.page.locator('canvas').screenshot({ path: 'docs/screenshots/m6-mobile.png' });
    await mobile.context.close();
  }
  await context.close();
} });
