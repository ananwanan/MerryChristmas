import { fixedTime } from './render-evidence-shared.mjs';

const m3Probes = [
  { name: 'AO', section: 'ao', off: { ambientOcclusion: false } },
  { name: 'Bloom', section: 'bloom', off: { bloom: false } },
  { name: 'DOF', section: 'output', camera: 'macro', on: { depthOfField: true, aperture: 0.47, maxBlur: 18 } },
  { name: 'Color grading', section: 'output', off: { colorGrading: false } },
  { name: 'Foliage transmission', section: 'scene', camera: 'macro', off: { foliageTransmission: false } },
  { name: 'Cached shadows', section: 'scene', off: { shadows: false } },
  { name: 'Shadow refresh', section: 'scene', dirty: true },
  { name: 'HDR MSAA', section: 'scene', off: { antialiasing: false } },
];

/** Adjacent alternating A/B frames reduce drift from clock changes and swap-chain scheduling. */
export async function effectCosts(page, baseSettings, tests = m3Probes, pairCount = 16) {
  await page.setViewportSize({ width: 1920, height: 1080 });
  return page.evaluate(async ({ baseSettings, fixedTime, tests, pairCount }) => {
    const lab = window.renderLab;
    const { renderer, statistics } = lab.engine;
    const { gl, three } = renderer;
    const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    if (!ext) return { status: 'Not Run', reason: 'GPU timer query extension unavailable' };
    const originalRender = three.render;
    const originalBegin = statistics.begin;
    const originalEnd = statistics.end;
    const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    let armed, inside = false;
    let pending = [];
    const results = [];
    const median = (numbers) => [...numbers].sort((a, b) => a - b)[Math.floor(numbers.length * 0.5)] ?? null;
    function discardQueries() {
      for (const record of pending) gl.deleteQuery(record.query);
      pending = [];
    }
    function poll() {
      if (gl.getParameter(ext.GPU_DISJOINT_EXT)) {
        discardQueries();
        return;
      }
      pending = pending.filter((record) => {
        if (!gl.getQueryParameter(record.query, gl.QUERY_RESULT_AVAILABLE)) return true;
        const ms = gl.getQueryParameter(record.query, gl.QUERY_RESULT) / 1e6;
        record.frame.push(ms);
        gl.deleteQuery(record.query);
        return false;
      });
    }
    statistics.begin = () => {};
    statistics.end = () => {};
    three.render = function (...args) {
      if (!armed || inside) return originalRender.apply(this, args);
      const target = three.getRenderTarget();
      const name = !target ? 'output' : target.depthTexture ? 'scene' :
        target.texture.name.startsWith('Bloom ') ? 'bloom' : target.texture.name.startsWith('Reduced AO') ? 'ao' : undefined;
      if (name !== armed.section) return originalRender.apply(this, args);
      const query = gl.createQuery();
      if (!query) return originalRender.apply(this, args);
      inside = true;
      gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
      try { return originalRender.apply(this, args); }
      finally {
        gl.endQuery(ext.TIME_ELAPSED_EXT);
        pending.push({ query, frame: armed.frame });
        inside = false;
      }
    };
    try {
      lab.capture(fixedTime);
      lab.engine.camera.controls.autoRotate = false;
      for (const test of tests) {
        const clean = { ...baseSettings, quality: 'High', shadows: true, antialiasing: true, renderView: 'beauty' };
        lab.settings(clean);
        await lab.ready();
        lab.camera(test.camera ?? 'three-quarter');
        // Compile both variants, including the shadow and MSAA configurations, before timing.
        for (const patch of [test.on, test.off, test.on]) lab.settings({ ...clean, ...patch });
        await nextFrame();
        const pairs = [];
        for (let i = 0; i < pairCount; i++) {
          const pair = { on: [], off: [] };
          for (const mode of i % 2 ? ['off', 'on'] : ['on', 'off']) {
            lab.settings({ ...clean, ...test[mode] });
            if (mode === 'on' && test.dirty) lab.engine.scenes.current.lighting.invalidateShadows();
            armed = { section: test.section, frame: pair[mode] };
            lab.capture(fixedTime);
            armed = undefined;
            await nextFrame();
            poll();
          }
          pairs.push(pair);
        }
        for (let i = 0; pending.length && i < 50; i++) {
          await nextFrame();
          poll();
        }
        discardQueries();
        const sum = (frame) => frame.reduce((a, b) => a + b, 0);
        const singleEffect = test.section === 'ao' || test.section === 'bloom';
        const complete = pairs.filter(({ on, off }) => on.length === (test.section === 'bloom' ? 3 : 1) && (singleEffect || off.length === 1));
        const differences = complete.map(({ on, off }) => sum(on) - sum(off));
        results.push({
          name: test.name, section: test.section, pairs: complete.length,
          onMedianMs: median(complete.map(({ on }) => sum(on))),
          offMedianMs: median(complete.map(({ off }) => sum(off))),
          pairedDeltaMedianMs: median(differences),
          nonnegativePairs: differences.filter((delta) => delta >= 0).length,
        });
      }
    } finally {
      discardQueries();
      three.render = originalRender;
      statistics.begin = originalBegin;
      statistics.end = originalEnd;
    }
    return { status: 'Measured', samplesPerVariant: pairCount, effects: results };
  }, { baseSettings, fixedTime, tests, pairCount });
}
