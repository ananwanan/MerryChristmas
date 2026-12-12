import { preview } from 'vite';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { requireHardware, withEvidence } from './render-evidence-shared.mjs';

const performanceRun = process.argv.includes('--hardware');
const baseline = process.env.M10_BASELINE_DIST ?? 'output/m10/base10';
const soakOnly = performanceRun && process.argv.includes('--soak-only');
const port = soakOnly ? 4234 : performanceRun ? 4230 : 4232;
const server = await preview({ build: { outDir: baseline }, preview: { host: '127.0.0.1', port: port + 1, strictPort: true } });
await mkdir('output/m10', { recursive: true });
try {
  await withEvidence({ port, gpu: true, gpuArgs: ['--disable-backgrounding-occluded-windows',
    '--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-features=CalculateNativeWinOcclusion'],
  async run({ browser, platform, errors }) {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    page.on('pageerror', error => { console.error(error); errors.push(error.message); });
    const open = async (m9 = false, query = '?capture&scene=winter&quality=High') => {
      await page.goto('http://127.0.0.1:' + (m9 ? port + 1 : port) + '/' + query);
      await page.bringToFront();
      await page.waitForSelector('canvas[data-rendered]');
      await page.evaluate(() => window.renderLab?.ready());
      if (query) requireHardware(await page.evaluate(() => window.renderLab.engine.renderer.capabilities));
    };
    const click = selector => page.locator(selector).click();
    const shot = async name => {
      await page.waitForTimeout(450);
      await page.screenshot({ path: 'docs/screenshots/m10-' + name + '.png' });
      console.log(name);
    };
    if (!performanceRun) {
      for (const old of [true,false]) {
        await open(old);
        await page.evaluate(() => window.renderLab.capture(1.25));
        await shot(old ? 'baseline-m9' : 'matched');
      }
      await open(false, '');
      await shot('welcome');
      await click('#skip');
      await shot('desktop-overview');
      await click('#lab-panel > summary');
      await shot('settings');
      await click('#lab-panel > summary');
      await click('#explore');
      await shot('explore');
      for (const [preset,button,name] of [['coco-overview','#pet','coco'],['gifts','#gift','gift']]) {
        await page.selectOption('#tree-camera',preset);
        await page.waitForTimeout(1400);
        await click(button);
        await shot(name + '-interaction');
      }
      await click('#gift');
      await click('#reset-camera');
      await click('#photo');
      await shot('photo-mode');
      await click('#freeze');
      const exports = [];
      const checkDownload = async (width, height, selector) => {
        const [download] = await Promise.all([page.waitForEvent('download'),click(selector)]);
        const bytes = await readFile(await download.path());
        assert.equal(bytes.subarray(1,4).toString(),'PNG');
        assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [width,height]);
        assert.deepEqual(await page.evaluate(() => {
          const canvas = document.querySelector('canvas');
          return [canvas.width,canvas.height];
        }), [1920,1080]);
        exports.push({selector,width,height,bytes:bytes.length});
        if (selector === '#save-card' || width === 3840)
          await download.saveAs('output/m10/' + (selector === '#save-card' ? 'card' : 'photo') + '.png');
      };
      for (const size of ['','1920x1080','2560x1440','3840x2160','1080x1920']) {
        await page.selectOption('#size',size);
        const [w,h] = (size || '1920x1080').split('x').map(Number);
        await checkDownload(w,h,'#save');
      }
      await click('#back');
      await click('#card');
      await shot('greeting');
      await checkDownload(1920,1080,'#save-card');
      console.log(exports);
      await writeFile('output/m10/downloads.json',JSON.stringify(exports,null,2));
      await click('#return');
      await click('#play-film');
      await click('[data-film=skip]');
      await page.waitForTimeout(4500);
      await click('[data-film=toggle]');
      await shot('cinema');
      await click('[data-film=exit]');
      await click('#explore');
      await page.setViewportSize({ width: 390, height: 844 });
      await shot('mobile-overview');
      await page.setViewportSize({ width: 360, height: 640 });
      await click('#photo');
      await page.screenshot({ path: 'output/m10/phone-photo.png' });
      await click('#back');
      await page.setViewportSize({ width: 640, height: 360 });
      await click('#lab-panel > summary');
      await page.screenshot({ path: 'output/m10/landscape-settings.png' });
      return;
    }
    const report = { platform, errors, measurements: [], observations: [] };
    const cdp = await page.context().newCDPSession(page);
    const flush = () => writeFile(soakOnly ? 'docs/validation/m10-soak.json' : 'docs/validation/m10-rtx4060ti.json', JSON.stringify(report,null,2) + '\n');
    const sample = async ms => {
      await page.evaluate(() => window.renderLab.engine.statistics.beginSample());
      await page.waitForTimeout(ms);
      return page.evaluate(() => {
        const { engine } = window.renderLab;
        const { gl } = engine.renderer;
        const { active,buffers,bytes } = engine.audio.diagnostics();
        return { visibility: document.visibilityState, focused: document.hasFocus(), gpu: engine.renderer.capabilities.gpu, drawingBuffer: [gl.drawingBufferWidth,gl.drawingBufferHeight],
          stats: engine.statistics.endSample(), nodes: document.getElementsByTagName('*').length, active,buffers,bytes };
      });
    };
    for (const [width,height,quality] of soakOnly ? [] : [[1920,1080,'High'],[2560,1440,'High'],[3840,2160,'Ultra']]) {
      for (const mode of ['explore','film']) for (const old of [true,false]) {
        await page.setViewportSize({width,height});
        await open(old,'?capture&captureAudio&scene=winter&quality=' + quality);
        await page.evaluate(mode => {
          const lab = window.renderLab;
          if (mode === 'film') { lab.film.capture(8); lab.film.play(); }
          else { lab.capture(0); lab.camera('clearing'); lab.engine.resume('capture'); }
        },mode);
        await page.waitForTimeout(1500);
        const result = await sample(8000);
        report.measurements.push({ version: old ? 'M9' : 'M10',mode,width,height,quality,...result });
        console.log(width, mode, old, result.stats.fps);
        await flush();
      }
    }
    await page.setViewportSize({width:1920,height:1080});
    await open(false,'?capture&captureAudio&scene=winter&quality=High');
    await click('#audio-panel summary');
    await click('#enable-sound');
    await click('#audio-panel summary');
    await page.evaluate(() => window.renderLab.engine.resume('capture'));
    const start = Date.now();
    while (Date.now()-start < 1800000) {
      await page.bringToFront();
      for (const selector of ['#lab-panel > summary','#lab-panel > summary','#photo','#freeze','#back','#card','#return','#play-film'])
        await click(selector);
      const result = await sample(25000);
      await click('[data-film=exit]');
      const counters = await cdp.send('Memory.getDOMCounters');
      report.observations.push({ elapsed: (Date.now()-start)/1000,counters,...result });
      await flush();
    }
  } });
} finally { await server.close(); }
