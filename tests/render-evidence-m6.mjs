import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { preview } from 'vite';
import { validateHardware } from './m6-hardware-validation.mjs';
import { withEvidence, fixedTime, openEvidence, requireHardware } from './render-evidence-shared.mjs';

const hardware = process.argv.includes('--hardware');
const headroom = process.argv.includes('--headroom');
const stabilityOnly = process.argv.includes('--stability-only');
const practicalsOnly = process.argv.includes('--practicals-only');
const matchedOnly = process.argv.includes('--matched-only');
const recoveryOnly = process.argv.includes('--recovery-only');
const review = process.argv.includes('--gpu-review') || process.argv.includes('--gpu-captures') || hardware;
const orbit = process.argv.includes('--orbit');
const subsets = [headroom, stabilityOnly, practicalsOnly, matchedOnly, recoveryOnly].filter(Boolean);
if (subsets.length && !hardware) throw new Error('Performance subsets require --hardware.');
if (subsets.length > 1) throw new Error('Choose one hardware subset.');
await mkdir('docs/screenshots', { recursive: true });
await withEvidence({ port: 4186, gpu: review, gpuArgs: headroom ? ['--disable-frame-rate-limit'] : [], async run({ open, browser, errors, platform }) {
  if (hardware) {
    await validateHardware({ browser, errors, platform, headroom, stabilityOnly, practicalsOnly, matchedOnly, recoveryOnly });
    return;
  }
  const { page, context } = await open({ width: 1280, height: 800 }, false, 'winter');
  const hide = 'main > header, main > .toolbar { visibility: hidden }';
  await page.addStyleTag({ content: hide });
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
    await capture('placement-debug', 'gifts');
    const show = await page.addStyleTag({ content: 'main > .toolbar { visibility: visible }' });
    await page.locator('#lab-panel > summary').click();
    await page.screenshot({ path: 'docs/screenshots/m6-debug-panel.png' });
    await page.locator('#lab-panel > summary').click();
    await show.evaluate(style => style.remove());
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
    if (process.env.M6_BASELINE_DIST) {
      const baseline = await preview({ build: { outDir: resolve(process.env.M6_BASELINE_DIST) },
        preview: { host: '127.0.0.1', port: 4196, strictPort: true } });
      try {
        const old = await openEvidence(browser, 'http://127.0.0.1:4196', errors, { width: 1280, height: 800 }, false, 'winter');
        await old.page.addStyleTag({ content: hide });
        await old.page.evaluate(time => window.renderLab.capture(time), fixedTime);
        const before = 'docs/screenshots/m6-m5-baseline.png', after = 'docs/screenshots/m6-decorations-on.png';
        await old.page.locator('canvas').screenshot({ path: before });
        await old.context.close();
        execFileSync(process.env.M6_PYTHON ?? 'python', ['-c', `from PIL import Image, ImageDraw
import sys
images = [Image.open(path).convert("RGB") for path in sys.argv[1:3]]
w, h = images[0].size
assert images[1].size == (w, h)
out = Image.new("RGB", (w * 2, h + 32), "#141e2f")
for i, (frame, title) in enumerate(zip(images, ("M5  /  Winter Scene", "M6  /  Christmas decorations"))):
    out.paste(frame, (i * w, 32))
    ImageDraw.Draw(out).text((i * w + 12, 10), title, fill="#faf0df")
out.save(sys.argv[3])`, before, after, 'docs/screenshots/m6-m5-comparison.png']);
      } finally { await baseline.close(); }
    }
  }
  if (orbit) {
    const frames = await mkdtemp(join(tmpdir(), 'merrychristmas-m6-orbit-'));
    try {
      await page.setViewportSize({ width: 768, height: 432 });
      await page.evaluate(async () => {
        window.renderLab.settings({ quality: 'High', decorationTheme: 'Classic Christmas' });
        await window.renderLab.ready();
      });
      const count = 54;
      for (let index = 0; index < count; index++) {
        await page.evaluate(({ index, count, fixedTime }) => {
          const lab = window.renderLab, camera = lab.engine.camera;
          const angle = index / count * Math.PI * 2 - 0.35;
          const height = 3.65 + 7.3 * (1 - Math.max(0, Math.cos(angle)) ** 10);
          camera.restore({ ...camera.state, target: [0.4, 2.38, -0.5],
            position: [0.4 + Math.sin(angle) * 11.8, height, -0.5 + Math.cos(angle) * 11.8] });
          lab.capture(fixedTime + index / 12);
        }, { index, count, fixedTime });
        await page.locator('canvas').screenshot({ path: join(frames, String(index).padStart(3, '0') + '.png') });
      }
      execFileSync(process.env.M6_PYTHON ?? 'python', ['-c', `from pathlib import Path
from PIL import Image
import sys
images = [Image.open(path).convert("RGB") for path in sorted(Path(sys.argv[1]).glob("*.png"))]
images[0].save(sys.argv[2], save_all=True, append_images=images[1:], duration=83, loop=0, quality=82, method=5)`,
      frames, 'docs/screenshots/m6-orbit.webp']);
    } finally { await rm(frames, { recursive: true, force: true }); }
  }
  await context.close();
} });
