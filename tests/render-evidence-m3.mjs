import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fixedTime, measure, requireHardware, seed, warmupSeconds, withEvidence } from './render-evidence-shared.mjs';
import { compareOrbit } from './render-orbit-comparison.mjs';
import { effectCosts } from './render-effect-costs.mjs';

const hardware = process.argv.includes('--hardware');
const gpuCaptures = process.argv.includes('--gpu-captures');
const draft = process.argv.includes('--draft');
const soak = process.argv.includes('--soak');
const orbitCompare = process.argv.includes('--orbit-compare');
const costsOnly = process.argv.includes('--effect-costs');
const churnOnly = process.argv.includes('--churn');
const seconds = Number(process.env.M3_SAMPLE_SECONDS ?? 30);
const soakSeconds = Number(process.env.M3_SOAK_SECONDS ?? 600);
if (!(seconds > 0 && seconds <= 300) || !(soakSeconds >= 60 && soakSeconds <= 3600)) throw new Error('Invalid M3 sampling window');
const output = '.m3-results';
const screenshots = draft ? output + '/draft' : 'docs/screenshots';
const scenarioFilter = process.env.M3_SCENARIO;
const shotFilter = process.env.M3_SHOT;
const checkedInEvidence = new URL('../docs/validation/m3-rtx4060ti.json', import.meta.url);
const baselineEntries = process.env.M3_BASELINE_CAPTURE
  ? (JSON.parse(await readFile(process.env.M3_BASELINE_CAPTURE, 'utf8'))).screenshots
  : JSON.parse(await readFile(checkedInEvidence, 'utf8').catch(() => '{}')).m2Baseline?.cameraPoses ?? [];
const settings = {
  lightingPreset: 'Winter Night', ambientOcclusion: true, depthOfField: false, autoFocus: true,
  bloom: true, foliageTransmission: true, shadows: true, colorGrading: true, antialiasing: true,
};
const tiers = ['Low', 'Medium', 'High', 'Ultra'];
const shots = [
  { name: 'tree-front', camera: 'front', baseline: 'tree-front' },
  { name: 'tree-three-quarter', baseline: 'tree-three-quarter' },
  { name: 'tree-back', camera: 'back', baseline: 'tree-back' },
  { name: 'needle-macro', camera: 'macro', baseline: 'needle-macro' },
  { name: 'bark-detail', camera: 'trunk', baseline: 'trunk-detail' },
  { name: 'snow-detail', camera: 'snow', baseline: 'snow-detail' },
  { name: 'foliage-transmission-on', camera: 'macro', settings: { lightingPreset: 'Moonlit Forest' } },
  { name: 'foliage-transmission-off', camera: 'macro', settings: { lightingPreset: 'Moonlit Forest', foliageTransmission: false } },
  { name: 'warm-transmission-on', camera: 'macro', settings: { lightingPreset: 'Golden Christmas' } },
  { name: 'warm-transmission-off', camera: 'macro', settings: { lightingPreset: 'Golden Christmas', foliageTransmission: false } },
  { name: 'ao-on', camera: 'branch' },
  { name: 'ao-off', camera: 'branch', settings: { ambientOcclusion: false } },
  { name: 'ao-only', camera: 'branch', settings: { renderView: 'ao' } },
  { name: 'depth', settings: { renderView: 'depth' } },
  { name: 'shadow', settings: { renderView: 'shadow' } },
  { name: 'dof-on', camera: 'macro', settings: { depthOfField: true, aperture: 0.47, maxBlur: 18 } },
  { name: 'dof-off', camera: 'macro', settings: { aperture: 0.47, maxBlur: 18 } },
  { name: 'lighting-winter-night' },
  { name: 'lighting-golden-christmas', settings: { lightingPreset: 'Golden Christmas' } },
  { name: 'lighting-moonlit-forest', settings: { lightingPreset: 'Moonlit Forest' } },
  ...tiers.map((quality) => ({ name: quality.toLowerCase(), settings: { quality } })),
  { name: 'mobile', mobile: true, settings: { quality: 'Medium' } },
  { name: 'material-review', lab: true, settings: { lightingPreset: 'Neutral Material Review' } },
  { name: 'bloom-on', lab: true, settings: { lightingPreset: 'Golden Christmas' } },
  { name: 'bloom-off', lab: true, settings: { lightingPreset: 'Golden Christmas', bloom: false } },
];

async function capture(page, shot) {
  const baseline = baselineEntries.find(({ name }) => name === shot.baseline);
  const pose = baseline?.pose;
  const result = await page.evaluate(async ({ shot, pose, settings, seed, fixedTime }) => {
    const lab = window.renderLab;
    lab.settings({ quality: 'High', exposure: 1, postProcessing: true, renderView: 'beauty', aperture: 0.26, maxBlur: 10,
      ...settings, ...shot.settings });
    if (!shot.lab) await lab.treeOptions({ seed, crownProfile: 'Natural', snowCoverage: 0.24 });
    await lab.ready();
    lab.camera(shot.camera ?? (shot.lab ? 'default' : 'three-quarter'));
    if (pose) lab.engine.camera.restore(pose);
    // Reopening on the same composition may enter the LOD hysteresis from a prior macro.
    // Establish an identical distant state before restoring the chosen pose for a paired capture.
    const framePose = lab.engine.camera.state;
    if (!shot.lab) {
      const distant = framePose.position.map((p, index) => framePose.target[index] + (p - framePose.target[index]) * 38);
      lab.engine.camera.restore({ ...framePose, position: distant });
      lab.capture(fixedTime);
      lab.engine.camera.restore(framePose);
    }
    lab.capture(fixedTime);
    lab.capture(fixedTime);
    const { engine } = lab;
    return {
      pose: engine.camera.state, stats: engine.statistics.snapshot(), tree: engine.scenes.current.statistics,
      effects: engine.pipeline.diagnostics, lights: engine.scenes.current.lighting.diagnostics(),
      drawingBuffer: [engine.renderer.gl.drawingBufferWidth, engine.renderer.gl.drawingBufferHeight],
    };
  }, { shot, pose, settings, seed, fixedTime });
  await page.screenshot({ path: screenshots + '/m3-' + shot.name + '.png', scale: 'css' });
  return { ...shot, comparedTo: pose ? baseline.name : undefined, cssViewport: page.viewportSize(), ...result };
}

async function comparison(browser, results) {
  const matches = results.filter(({ baseline }) => !!baseline);
  if (!matches.length || draft) return;
  const page = await browser.newPage({ viewport: { width: 1100, height: 710 } });
  try {
    const rows = await Promise.all(matches.map(async ({ name, baseline }) => {
      const paths = ['docs/screenshots/m2-' + baseline + '.png', screenshots + '/m3-' + name + '.png'];
      const images = await Promise.all(paths.map((path) => readFile(path, 'base64')));
      return '<figure>' + images.map((image, i) => '<div><figcaption>M' + (2 + i) + ' · ' + name.replaceAll('-', ' ') +
        '</figcaption><img src="data:image/png;base64,' + image + '"></div>').join('') + '</figure>';
    }));
    await page.setContent('<style>body{margin:0;padding:12px;background:#101a2b;color:#eee;font:14px system-ui}' +
      'figure{margin:0 0 14px;display:grid;grid-template-columns:1fr 1fr;gap:12px}img{width:100%;display:block}' +
      'figcaption{padding:5px 0}</style>' + rows.join(''));
    await page.screenshot({ path: screenshots + '/m3-m2-comparison.png', fullPage: true });
  } finally { await page.close(); }
}

const performanceScenarios = [
  ...tiers.map((quality) => ({ name: quality + ' 1080p', quality })),
  { name: 'High 1440p', width: 2560, height: 1440 },
  { name: 'Ultra 4K exploration', quality: 'Ultra', width: 3840, height: 2160 },
  { name: 'High / orbit', orbit: true },
  { name: 'High / snow close-up', camera: 'snow' },
  { name: 'High / needle macro', camera: 'macro' },
  { name: 'High / AO off', settings: { ambientOcclusion: false } },
  { name: 'High / bloom off', settings: { bloom: false } },
  { name: 'High / macro DOF on', camera: 'macro', settings: { depthOfField: true, aperture: 0.47, maxBlur: 18 } },
  { name: 'High / macro transmission off', camera: 'macro', settings: { foliageTransmission: false } },
  { name: 'High / shadows off', shadows: false },
  { name: 'High / grading off', settings: { colorGrading: false } },
  { name: 'High / MSAA off', settings: { antialiasing: false } },
  { name: 'Ultra / all effects', quality: 'Ultra', camera: 'macro', settings: { depthOfField: true } },
];

async function exercise(page) {
  await page.setViewportSize({ width: 1280, height: 720 });
  return page.evaluate(async ({ settings, seed, fixedTime, tiers }) => {
    const lab = window.renderLab;
    const { engine } = lab;
    lab.capture(fixedTime);
    engine.camera.controls.autoRotate = false;
    const state = () => {
      lab.capture(fixedTime);
      const { geometries, textures } = engine.statistics.snapshot();
      return { geometries, textures, scene: engine.scenes.current.id,
        lights: engine.scenes.current.lighting.diagnostics(), effects: engine.pipeline.diagnostics };
    };
    const apply = async (patch = {}) => {
      lab.settings({ ...settings, quality: 'High', ...patch });
      await lab.ready();
    };
    async function warmAndSnapshot() {
      await apply({ lightingPreset: 'Neutral Material Review' });
      await apply();
      lab.camera('three-quarter');
      return state();
    }
    await warmAndSnapshot();
    // Establish the same allocation history as the scene-replacement cycles.
    await lab.switchScene('lab');
    await lab.switchScene('tree');
    const baseline = await warmAndSnapshot();
    const cycles = [];
    console.info('M3 resource baseline settled');
    for (let cycle = 1; cycle <= 5; cycle++) {
      for (const quality of tiers) {
        console.info('M3 resource cycle ' + cycle + ' settings ' + quality);
        await apply({ quality, lightingPreset: 'Golden Christmas', depthOfField: true, ambientOcclusion: false });
      }
      console.info('M3 resource cycle ' + cycle + ' regeneration');
      await apply({ lightingPreset: 'Moonlit Forest' });
      await lab.treeOptions({ seed: seed + cycle }, true);
      console.info('M3 resource cycle ' + cycle + ' scene replacement');
      await lab.switchScene('lab');
      await lab.switchScene('tree');
      await lab.treeOptions({ seed }, true);
      console.info('M3 resource cycle ' + cycle + ' environment restore');
      cycles.push(await warmAndSnapshot());
      console.info('M3 resource cycle ' + cycle + ' settled');
    }
    let restored = { status: 'Not Run' };
    const gl = engine.renderer.gl;
    const extension = gl.getExtension('WEBGL_lose_context');
    if (extension) {
      console.info('M3 requesting real context loss');
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Context did not restore in time')), 12000);
        engine.renderer.canvas.addEventListener('webglcontextlost', () => setTimeout(() => extension.restoreContext(), 450), { once: true });
        engine.renderer.canvas.addEventListener('webglcontextrestored', () => { clearTimeout(timer); resolve(); }, { once: true });
        extension.loseContext();
      });
      const recovered = await warmAndSnapshot();
      console.info('M3 restored and repopulated graphics resources');
      restored = { status: gl.isContextLost() || !engine.renderer.canvas.dataset.rendered ? 'Failed' : 'Passed', recovered };
      if (restored.status === 'Failed') throw new Error('Restored canvas did not produce a frame');
    }
    return { baseline, cycles, restored };
  }, { settings, seed, fixedTime, tiers });
}

await mkdir(output, { recursive: true });
await withEvidence({ port: Number(process.env.M3_PREVIEW_PORT ?? 4183), gpu: hardware || gpuCaptures || orbitCompare || costsOnly || churnOnly,
  run: async ({ browser, open, errors, platform }) => {
  const { page, context } = await open({ width: 1280, height: 720 });
  const renderer = await page.evaluate(() => window.renderLab.engine.renderer.capabilities);
  const report = { date: new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' }),
    platform, browser: browser.version(), renderer, errors, seed, fixedTime };
  if (orbitCompare) {
    const dist = process.env.M3_BASELINE_DIST;
    if (!dist) throw new Error('M3_BASELINE_DIST must name the production dist for the M2 baseline');
    requireHardware(renderer);
    report.orbit = await compareOrbit(page, browser, errors, dist);
    await writeFile(output + '/orbit.json', JSON.stringify(report, null, 2) + '\n');
  } else if (costsOnly) {
    requireHardware(renderer);
    report.effectCosts = await effectCosts(page, settings);
    await writeFile(output + '/costs.json', JSON.stringify(report, null, 2) + '\n');
  } else if (churnOnly) {
    requireHardware(renderer);
    let stage = 'startup';
    const logged = new Set();
    page.on('console', (message) => {
      if (message.type() === 'info' && message.text().startsWith('M3 ')) {
        stage = message.text();
        console.log(stage);
      } else if (/GL_INVALID|shader error/i.test(message.text()) && !logged.has(stage)) {
        logged.add(stage);
        console.log(stage + ' / ' + message.text());
      }
    });
    report.churn = await exercise(page);
    await writeFile(output + '/churn.json', JSON.stringify(report, null, 2) + '\n');
  } else if (hardware) {
    requireHardware(renderer);
    const path = output + (soak ? '/soak.json' : scenarioFilter ? '/hardware-filtered.json' : '/hardware.json');
    const scenarios = soak ? [{ name: 'High 1080p soak / orbit', orbit: true }] : performanceScenarios;
    const chosen = scenarios.filter(({ name }) => !scenarioFilter || scenarioFilter === name);
    if (!chosen.length) throw new Error('Unknown M3_SCENARIO: ' + scenarioFilter);
    Object.assign(report, { sampleSeconds: soak ? soakSeconds : seconds, warmupSeconds, scenarios: [] });
    for (const scenario of chosen) {
      const result = await measure(page, scenario, report.sampleSeconds, settings);
      report.scenarios.push(result);
      console.log(JSON.stringify(result));
      await writeFile(path, JSON.stringify(report, null, 2) + '\n');
    }
    if (!scenarioFilter && !soak) {
      report.effectCosts = await effectCosts(page, settings);
      report.churn = await exercise(page);
    }
    await writeFile(path, JSON.stringify(report, null, 2) + '\n');
  } else {
    await mkdir(screenshots, { recursive: true });
    report.screenshots = [];
    const chosen = shots.filter(({ name }) => !shotFilter || new RegExp(shotFilter).test(name));
    if (!chosen.length) throw new Error('No matching M3_SHOT: ' + shotFilter);
    for (const shot of chosen) {
      if (shot.mobile || shot.lab) {
        const captureContext = await open(shot.mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 },
          !!shot.mobile, shot.lab ? 'lab' : 'tree');
        try { report.screenshots.push(await capture(captureContext.page, shot)); }
        finally { await captureContext.context.close(); }
      } else report.screenshots.push(await capture(page, shot));
      console.log('Captured ' + shot.name);
    }
    await comparison(browser, report.screenshots);
    await writeFile(output + (draft ? '/draft.json' : '/render.json'), JSON.stringify(report, null, 2) + '\n');
  }
  await context.close();
  },
});
