import { preview } from 'vite';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { requireHardware, withEvidence } from './render-evidence-shared.mjs';

// Run the scene matrix and the soak separately to keep comparable samples free of other rendering jobs.
const performanceRun = process.argv.includes('--hardware');
if (process.env.EVIDENCE_DIST) throw Error('Evidence requires the default public build');
const baseline = 'output/m10/base11';

const soakOnly = performanceRun && process.argv.includes('--soak-only');
const port = soakOnly ? 4254 : performanceRun ? 4250 : 4252;
const server = await preview({
  build: { outDir: baseline },
  preview: { host: '127.0.0.1', port: port + 1, strictPort: true },
});
await mkdir('output/m11', { recursive: true });
try {
  await withEvidence({
    port,
    gpu: true,
    gpuArgs: [
      '--disable-backgrounding-occluded-windows',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-features=CalculateNativeWinOcclusion',
    ],
    async run({ browser, platform, errors }) {
      const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
      page.on('pageerror', (error) => {
        console.error(error);
        errors.push(error.message);
      });
      const open = async (old = false, query = '?capture&scene=winter&quality=High') => {
        await page.goto('http://127.0.0.1:' + (old ? port + 1 : port) + '/' + query);
        await page.bringToFront();
        await page.waitForSelector('canvas[data-rendered]');
        await page.evaluate(() => window.renderLab?.ready());
        if (query) requireHardware(await page.evaluate(() => window.renderLab.engine.renderer.capabilities));
      };
      const click = (selector) => page.locator(selector).click();
      const shot = async (name) => {
        await page.waitForTimeout(450);
        await page.screenshot({ path: 'docs/screenshots/m11-' + name + '.png' });
        console.log(name);
      };
      if (!performanceRun) {
        await open(true);
        await page.evaluate(() => window.renderLab.capture(1.25));
        await shot('m10-comparison');
        await open();
        await page.evaluate(() => window.renderLab.capture(1.25));
        await shot('desktop');
        const choose = async (key, value) => page.selectOption('[data-edit=' + key + ']', value);
        const fill = async (key, value) =>
          page
            .locator('[data-edit=' + key + ']')
            .first()
            .fill(value);
        const design = async () => click('#personal details:nth-child(2) summary');
        const apply = async () => {
          await click('#personal footer button:nth-child(2)');
          await page.evaluate(() => window.renderLab.capture(1.25));
        };
        await click('#personalize');
        await fill('recipient', '小雪');
        await fill('title', '圣诞快乐');
        await fill('subtitle', 'Under the same winter sky');
        await fill(
          'body',
          '愿每一场雪，都落在你喜欢的屋檐。\n愿每一次归来，都有一盏灯为你而亮。',
        );
        await shot('personalization-editor');
        await apply();
        await click('#explore');
        await click('#gift3');
        await shot('gift-message');
        await click('#gift3');
        await click('#explore');
        for (const [layout, size, name] of [
          ['Cinematic Landscape', '1920x1080', 'greeting-landscape'],
          ['Romantic Portrait', '1080x1920', 'greeting-portrait'],
          ['Minimal Gold', '1080x1080', 'greeting-square'],
          ['Winter Story', '2560x1440', 'chinese-greeting'],
          ['Winter Story', '3840x2160', 'long-message'],
          ['Romantic Portrait', '2160x3840', 'large'],
        ]) {
          await click('#personalize');
          if (name === 'long-message')
            await fill(
              'body',
              '雪落在松枝上，炉火映着窗边的书。愿你记得这一夜的星光，也记得回家的路。 May this quiet light follow you home. '.repeat(
                4,
              ),
            );
          await design();
          await choose('layout', layout);
          await choose('size', size);
          await apply();
          await click('#card');
          await page.locator('#proof').waitFor();
          const [dl] = await Promise.all([page.waitForEvent('download'), click('#save-card')]);
          const bytes = await readFile(await dl.path());
          assert.equal(bytes.readUInt32BE(16) + 'x' + bytes.readUInt32BE(20), size);
          console.log(name, size);
          if (name !== 'large') await writeFile('docs/screenshots/m11-' + name + '.png', bytes);
          await click('#return');
        }
        for (const theme of ['Golden Romance', 'Winter Wonderland']) {
          await click('#personalize');
          await design();
          await choose('theme', theme);
          await apply();
          await page.waitForTimeout(3400);
          await shot(theme.toLowerCase().replace(' ', '-'));
        }
        await page.evaluate(() => window.renderLab.film.capture(90));
        await page.click('[data-film=hide]');
        await shot('cinematic-ending');
        await page.setViewportSize({ width: 390, height: 844 });
        await open();
        await shot('mobile');
        return;
      }
      const report = { platform, errors, measurements: [], observations: [], cycles: [] };
      const cdp = await page.context().newCDPSession(page);
      const flush = () =>
        writeFile(
          soakOnly ? 'docs/validation/m11-soak.json' : 'docs/validation/m11-rtx4060ti.json',
          JSON.stringify(report, null, 2) + '\n',
        );
      const sample = async (ms) => {
        await page.evaluate(() => window.renderLab.engine.statistics.beginSample());
        await page.waitForTimeout(ms);
        return page.evaluate(() => {
          const { engine } = window.renderLab;
          const { gl } = engine.renderer;
          const { active, buffers, bytes } = engine.audio.diagnostics();
          return {
            programs: engine.renderer.three.info.programs.length,
            visibility: document.visibilityState,
            focused: document.hasFocus(),
            gpu: engine.renderer.capabilities.gpu,
            drawingBuffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
            stats: engine.statistics.endSample(),
            nodes: document.getElementsByTagName('*').length,
            active,
            buffers,
            bytes,
          };
        });
      };
      for (const [width, height, quality] of soakOnly
        ? []
        : [
            [1920, 1080, 'High'],
            [2560, 1440, 'High'],
            [3840, 2160, 'Ultra'],
          ]) {
        for (const mode of ['explore', 'film', 'greeting'])
          for (let trial = 0; trial < 3; trial++)
            for (const old of [true, false]) {
              await page.setViewportSize({ width, height });
              await open(old, '?capture&captureAudio&scene=winter&quality=' + quality);
              await page.evaluate((mode) => {
                const lab = window.renderLab;
                if (mode === 'film') {
                  lab.film.capture(8);
                  lab.film.play();
                } else {
                  lab.capture(0);
                  lab.camera('clearing');
                  lab.engine.resume('capture');
                }
              }, mode);
              const before = Date.now();
              if (mode === 'greeting') {
                await click('#card');
                if (!old) await page.waitForSelector('#proof');
              }
              const entryMs = Date.now() - before;
              await page.waitForTimeout(1500);
              const result = await sample(mode === 'greeting' ? 1500 : 8000);
              report.measurements.push({
                version: old ? 'M10' : 'M11',
                mode,
                width,
                height,
                quality,
                trial,
                entryMs,
                ...result,
              });
              console.log(width, mode, old, result.stats.fps);
              await flush();
            }
      }
      await page.setViewportSize({ width: 1920, height: 1080 });
      await open(false, '?capture&captureAudio&scene=winter&quality=High');
      await click('#audio-panel summary');
      await click('#enable-sound');
      await click('#audio-panel summary');
      await page.evaluate(() => window.renderLab.engine.resume('capture'));
      if (!soakOnly) {
        const fixture = JSON.parse(await readFile('config/christmas.example.json', 'utf8'));
        const themes = ['Classic Christmas', 'Golden Romance', 'Winter Wonderland', 'Cozy Christmas', 'Silent Night'];
        for (let i = 0; i < 10; i++) {
          const theme = themes[i % 5];
          const start = Date.now();
          await click('#personalize');
          await page.locator('#personal input[type=file]').setInputFiles({
            name: 'fixture.json',
            mimeType: 'application/json',
            buffer: Buffer.from(JSON.stringify({ ...fixture, recipient: 'Winter ' + i })),
          });
          await page.waitForFunction(
            (i) => document.querySelector('[data-edit=recipient]').value === 'Winter ' + i,
            i,
          );
          await click('#personal details:nth-child(2) summary');
          await page.selectOption('[data-edit=theme]', theme);
          await click('#personal footer button:nth-child(2)');
          await click('#card');
          const [download] = await Promise.all([page.waitForEvent('download'), click('#save-card')]);
          assert.equal(await download.failure(), null);
          await click('#return');
          const durationMs = Date.now() - start;
          const stats = await sample(2000);
          const counters = await cdp.send('Memory.getDOMCounters');
          report.cycles.push({ theme, durationMs, ...stats, counters });
          await flush();
        }
        await click('#play-film');
        await page.waitForTimeout(1800);
        const state = () =>
          page.evaluate(() => {
            const { engine } = window.renderLab;
            const { active, context } = engine.audio.diagnostics();
            return {
              hidden: document.hidden,
              time: engine.film.timeline.time,
              paused: engine.loop.time.paused,
              frame: engine.statistics.snapshot().frame,
              active,
              context,
              ...engine.renderer.three.info.memory,
            };
          });
        const cover = await page.context().newPage();
        await cover.bringToFront();
        await page.waitForTimeout(900);
        const hidden = await state();
        await page.waitForTimeout(4000);
        const after = await state();
        await page.bringToFront();
        await cover.close();
        await page.waitForTimeout(1800);
        const returned = await state();
        await click('[data-film=exit]');
        await click('#explore');
        await click('#gift');
        await page.locator('#gift-greeting').waitFor();
        await click('#gift');
        await click('#explore');
        report.visibility = { hidden, after, returned };
        await flush();
        assert(hidden.hidden && hidden.paused && after.frame === hidden.frame && after.time === hidden.time);
        assert(!returned.hidden && !returned.paused && returned.time > after.time);
      }
      if (process.argv.includes('--matrix-only')) return;
      const start = Date.now();
      while (Date.now() - start < 1800000) {
        await page.bringToFront();
        for (const selector of [
          '#lab-panel > summary',
          '#lab-panel > summary',
          '#photo',
          '#freeze',
          '#back',
          '#card',
          '#return',
          '#play-film',
        ])
          await click(selector);
        const result = await sample(25000);
        await click('[data-film=exit]');
        const counters = await cdp.send('Memory.getDOMCounters');
        report.observations.push({ elapsed: (Date.now() - start) / 1000, counters, ...result });
        await flush();
      }
    },
  });
} finally {
  await server.close();
}
