import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { requireHardware } from './render-evidence-shared.mjs';

// Playwright normally emulates focus, which can keep document.hidden false
// even when another tab has been selected. Use a new, disposable profile.
export async function measureVisibility(portNumber) {
  const profile = mkdtempSync(join(tmpdir(), 'winter-'));
  const child = spawn(
    chromium.executablePath(),
    [
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-sync',
      '--user-data-dir=' + profile,
      '--remote-debugging-port=0',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  try {
    let port;
    for (let i = 0; i < 100 && !port; i++) {
      await delay(100);
      try {
        port = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0].trim();
      } catch {}
    }
    if (!port) throw Error('Could not start the temporary visibility profile');
    const browser = await chromium.connectOverCDP('http://127.0.0.1:' + port, { noDefaults: true });
    const c = browser.contexts()[0];

    try {
      const page = c.pages()[0] ?? (await c.newPage());
      const session = await c.newCDPSession(page);
      const { windowId } = await session.send('Browser.getWindowForTarget');
      await session.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } });
      const click = (selector) => page.locator(selector).click();
      await session.send('Browser.setWindowBounds', { windowId, bounds: { width: 1280, height: 800 } });
      await page.goto('http://127.0.0.1:' + portNumber + '/?capture&captureAudio&scene=winter&quality=High');
      await page.bringToFront();
      await page.waitForSelector('canvas[data-rendered]');
      await page.evaluate(() => window.renderLab.ready());
      requireHardware(await page.evaluate(() => window.renderLab.engine.renderer.capabilities));
      await click('#audio-panel summary');
      await click('#enable-sound');
      await click('#audio-panel summary');
      await page.evaluate(() => window.renderLab.engine.resume('capture'));
      await click('#play-film');
      await page.waitForTimeout(1800);
      const state = () =>
        page.evaluate(() => {
          const { engine } = window.renderLab;
          const { active, context } = engine.audio.diagnostics();
          return {
            hidden: document.hidden,
            focused: document.hasFocus(),
            time: engine.film.timeline.time,
            paused: engine.loop.time.paused,
            frame: engine.statistics.snapshot().frame,
            active,
            context,
            ...engine.renderer.three.info.memory,
          };
        });
      await page.evaluate(() => {
        window.changes = [];
        document.addEventListener('visibilitychange', () =>
          window.changes.push([performance.now(), document.visibilityState]),
        );
      });
      const before = await state();
      const cover = await c.newPage();
      await cover.goto('data:text/html,<title>Other tab</title>');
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

      return {
        browser: browser.version(),
        gpu: await page.evaluate(() => window.renderLab.engine.renderer.capabilities.gpu),
        events: await page.evaluate(() => window.changes),
        before,
        hidden,
        after,
        returned,
      };
    } finally {
      await (await browser.newBrowserCDPSession()).send('Browser.close');
    }
  } finally {
    await delay(800);
    if (child.exitCode === null) child.kill();
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 400 });
  }
}
