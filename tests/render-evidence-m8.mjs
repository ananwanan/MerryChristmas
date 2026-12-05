import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { seed, withEvidence } from './render-evidence-shared.mjs';
import { validateM8 } from './m8-hardware-validation.mjs';

const hardware = process.argv.includes('--hardware');
const output = 'docs/screenshots';
await mkdir(output, { recursive: true });
await withEvidence({ port: 4198, gpu: hardware || process.argv.includes('--gpu-review'), async run({ browser, open }) {
  const { page, context } = await open({ width: 1280, height: 800 }, false, 'winter');
  const prepare = page => page.evaluate(async seed => {
    const lab = window.renderLab;
    lab.settings({ quality: 'High', environmentSeed: 128305 });
    await lab.treeOptions({ seed, crownProfile: 'Natural' });
    await lab.ready();
  }, seed);
  await prepare(page);
  if (hardware) {
    await validateM8(page);
    return;
  }
  const captures = [
    ['opening', 2.5], ['forest-arrival', 8], ['tree-ignition', 15], ['tree-overview', 23],
    ['needle-macro', 26], ['ornament-macro', 33], ['star-reveal', 45],
    ['coco-portrait', 51], ['coco-watching-magic', 55], ['gift-reveal', 73], ['finale', 90],
  ];
  const shoot = async (page, time, path) => {
    await page.evaluate(time => window.renderLab.film.capture(time), time);
    // Let ResizeObserver apply the full film viewport on the first entry.
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    return page.screenshot({ path });
  };
  const clean = page => page.addStyleTag({ content: '.film-bar { visibility:hidden }' });
  await clean(page);
  const files = [];
  for (const [name, time] of captures) {
    const path = join(output, 'm8-' + name + '.png');
    await shoot(page, time, path);
    files.push(path);
  }
  const hash = pixels => createHash('sha256').update(pixels).digest('hex');
  await mkdir('output/m8', { recursive: true });
  const first = hash(await shoot(page, 54, 'output/m8/seek-first.png'));
  await shoot(page, 80);
  const last = hash(await shoot(page, 54, 'output/m8/seek-last.png'));
  const pixels = JSON.parse(execFileSync('python', ['-c', [
    'import json',
    'from PIL import Image, ImageChops',
    'load = lambda path: Image.open(path).convert("RGB")',
    'a, b = (load("output/m8/seek-" + name + ".png") for name in ("first", "last"))',
    'diff = ImageChops.difference(a, b)',
    'pixels = diff.get_flattened_data()',
    'print(json.dumps(dict(changed=sum(max(p) > 0 for p in pixels), peak=max(max(p) for p in pixels), total=a.width*a.height)))',
  ].join('\n')], { encoding: 'utf8' }));
  await writeFile('output/m8/repeated-seek.json', JSON.stringify({ seconds: 54, first, last, ...pixels }, null, 2));
  if (pixels.peak > 1 || pixels.changed > pixels.total * .0001) throw new Error('Repeated capture differed: ' + JSON.stringify(pixels));
  const mobile = await open({ width: 393, height: 720 }, true, 'winter');
  await prepare(mobile.page);
  await mobile.page.evaluate(async () => {
    window.renderLab.settings({ quality: 'Low' });
    await window.renderLab.ready();
  });
  await clean(mobile.page);
  await shoot(mobile.page, 90, join(output, 'm8-mobile-portrait.png'));
  await mobile.context.close();

  execFileSync('python', ['-c', [
    'import sys',
    'from PIL import Image',
    'sheet = Image.new("RGB", (1280, 800), "#080d17")',
    'for i, path in enumerate(sys.argv[2:]):',
    '    tile = Image.open(path).convert("RGB").resize((320, 200), Image.Resampling.LANCZOS)',
    '    sheet.paste(tile, (i % 4 * 320, i // 4 * 200))',
    'sheet.crop((0, 0, 1280, 600)).save(sys.argv[1])',
  ].join('\n'), join(output, 'm8-storyboard.png'), ...files]);
  const pageOrigin = new URL(page.url()).origin;
  if (process.argv.includes('--video')) {
    const frames = [];
    for (let index = 0; index < 20; index++) {
      const target = 'output/m8/gift-frame-' + index + '.png';
      await shoot(page, 67 + index / 5, target);
      frames.push(target);
    }
    execFileSync('python', ['-c', [
      'import sys',
      'from PIL import Image',
      'frames = [Image.open(p).convert("RGB").resize((640, 400), Image.Resampling.LANCZOS) for p in sys.argv[2:]]',
      'frames[0].save(sys.argv[1], save_all=True, append_images=frames[1:], duration=200, loop=0, quality=84)',
    ].join('\n'), 'output/m8/gift-reveal.webp', ...frames]);
  }
  await context.close();

  if (process.argv.includes('--video')) {
    const recording = await browser.newContext({
      viewport: { width: 1280, height: 800 }, recordVideo: { dir: 'output/m8', size: { width: 1280, height: 800 } },
    });
    const film = await recording.newPage();
    try {
      await film.goto(pageOrigin + '/?capture&scene=winter');
      await film.waitForFunction(() => window.renderLab && document.querySelector('canvas').dataset.rendered);
      await prepare(film);
      await clean(film);
      await film.evaluate(() => window.renderLab.film.play());
      await film.waitForFunction(() => window.renderLab.film.state().playback === 'complete', undefined, { timeout: 180_000 });
    } finally { await recording.close(); }
    await film.video().saveAs('output/m8/christmas-night.webm');
  }
} });
