import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium, firefox, webkit } from 'playwright';
import { preview } from 'vite';
import { softwareArgs } from './render-evidence-shared.mjs';

const port = Number(process.env.M9_BROWSER_PORT ?? 4202);
const baselineDist = process.env.M9_BASELINE_DIST;
const output = 'output/m9';
const candidate = await preview({ build: { outDir: process.env.EVIDENCE_DIST ?? 'dist' },
  preview: { host: '127.0.0.1', port, strictPort: true } });
const baseline = baselineDist && await preview({ build: { outDir: baselineDist },
  preview: { host: '127.0.0.1', port: port + 1, strictPort: true } });
const origin = address => `http://127.0.0.1:${address}`;
const report = { browsers: [], captures: [] };
await mkdir(output, { recursive: true });

try {
  for (const browserType of [chromium, firefox, webkit]) {
    let browser;
    let page;
    let phase = 'launch';
    try {
      browser = await browserType.launch(browserType === chromium ? { args: softwareArgs } : {});
      page = await browser.newPage({ viewport: { width: 560, height: 400 } });
      const ready = async url => {
        await page.goto(url);
        await page.locator('canvas[data-rendered=true]').waitFor({ timeout: 45_000 });
      };
      if (baseline && browserType === chromium) {
        phase = 'matched M8 capture';
        const captures = [];
        for (const address of [port + 1, port]) {
          await ready(origin(address) + '/?capture&scene=winter&quality=Low');
          await page.evaluate(() => window.renderLab.ready());
          const screenshots = [];
          for (const time of [3, 54, 74, 90]) {
            await page.evaluate(value => window.renderLab.film.capture(value), time);
            const file = `${output}/fixed-${address === port ? 'm9' : 'm8'}-${time}.png`;
            const image = await page.locator('canvas').screenshot({ path: file });
            screenshots.push({ time, file, sha256: createHash('sha256').update(image).digest('hex') });
          }
          captures.push(screenshots);
        }
        report.captures = captures[1].map((next, i) => ({ time: next.time, baseline: captures[0][i], candidate: next,
          byteIdentical: next.sha256 === captures[0][i].sha256 }));
      }
      phase = 'Winter Scene render';
      await ready(origin(port) + '/?capture&captureAudio&scene=winter&quality=Low');
      phase = 'AudioContext unlock and playback';
      await page.locator('#audio-panel summary').click();
      await page.getByRole('button', { name: 'Enable Sound' }).click();
      await page.waitForFunction(() => {
        const audio = window.renderLab.engine.audio.diagnostics();
        return audio.unlocked || audio.failure;
      }, undefined, { timeout: 12_000, polling: 100 });
      await page.evaluate(() => window.renderLab.film.play());
      const supportsContext = await page.evaluate(() => Boolean(window.AudioContext || window.webkitAudioContext));
      if (!supportsContext) {
        await page.waitForFunction(() => window.renderLab.engine.film.timeline.time > 1, undefined,
          { timeout: 12_000, polling: 100 });
        report.browsers.push({ browser: browserType.name(), version: browser.version(), result: 'visual fallback',
          audio: await page.evaluate(() => window.renderLab.engine.audio.diagnostics()) });
        continue;
      }
      await page.waitForFunction(() => window.renderLab.engine.audio.diagnostics().music === 'score', undefined,
        { timeout: 12_000, polling: 100 });
      report.browsers.push({ browser: browserType.name(), version: browser.version(), result: 'passed',
        audio: await page.evaluate(() => window.renderLab.engine.audio.diagnostics()) });
    } catch (error) {
      const offlineCodec = await page?.evaluate(async () => {
        const audio = new OfflineAudioContext(2, 32000, 32000);
        const response = await fetch('audio/score.mp3');
        const buffer = await audio.decodeAudioData(await response.arrayBuffer());
        return { seconds: buffer.duration, channels: buffer.numberOfChannels };
      }).catch(() => undefined);
      report.browsers.push({ browser: browserType.name(), version: browser?.version(), phase,
        result: 'unverified', error: error.message, offlineCodec });
    } finally {
      await browser?.close();
      await writeFile(output + '/browser-compatibility.json', JSON.stringify(report, null, 2) + '\n');
    }
  }
} finally {
  await baseline?.close();
  await candidate.close();
}
