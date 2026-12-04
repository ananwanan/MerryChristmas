import { resolve } from 'node:path';
import { preview } from 'vite';
import { fixedTime, openEvidence, requireHardware, seed } from './render-evidence-shared.mjs';

async function sweep(page, antialiasing, pose) {
  return page.evaluate(async ({ antialiasing, pose, seed, fixedTime }) => {
    const lab = window.renderLab;
    lab.settings({ quality: 'High', antialiasing, exposure: 1, depthOfField: false, debug: false });
    await lab.treeOptions({ seed, snowCoverage: 0.24, crownProfile: 'Natural' });
    lab.camera('three-quarter');
    const { engine } = lab;
    const { gl } = engine.renderer;
    const start = pose ?? engine.camera.state;
    const eye = start.position.map((value, index) => value - start.target[index]);
    const width = Math.round(gl.drawingBufferWidth * 0.16);
    const height = Math.round(gl.drawingBufferHeight * 0.65);
    const pixels = new Uint8Array(width * height * 4);
    const previous = new Float32Array(width * height);
    const previousDelta = new Float32Array(width * height);
    const series = 40, stepRadians = 0.0025;
    let frameDiff = 0, temporal = 0, spatial = 0;
    for (let frame = 0; frame < series; frame++) {
      const yaw = frame * stepRadians;
      const c = Math.cos(yaw), s = Math.sin(yaw);
      engine.camera.restore({ ...start, position: [
        start.target[0] + eye[0] * c + eye[2] * s, start.position[1],
        start.target[2] + eye[2] * c - eye[0] * s,
      ] });
      lab.capture(fixedTime);
      gl.readPixels((gl.drawingBufferWidth - width) >> 1, Math.round(gl.drawingBufferHeight * 0.19),
        width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      let left = 0;
      for (let i = 0; i < previous.length; i++) {
        const offset = 4 * i;
        const luma = (0.2126 * pixels[offset] + 0.7152 * pixels[offset + 1] + 0.0722 * pixels[offset + 2]) / 255;
        const delta = luma - previous[i];
        if (i % width) spatial += Math.abs(luma - left);
        if (frame > 0) frameDiff += Math.abs(delta);
        if (frame > 1) temporal += Math.abs(delta - previousDelta[i]);
        left = previous[i] = luma;
        previousDelta[i] = delta;
      }
    }
    const meanSpatial = spatial / ((width - 1) * height * series);
    const meanTemporal = temporal / (width * height * (series - 2));
    return {
      pose: start, series, stepRadians, crop: [width, height],
      drawingBuffer: [gl.drawingBufferWidth, gl.drawingBufferHeight], msaa: engine.pipeline.samples,
      meanFrameLumaDelta: frameDiff / (width * height * (series - 1)),
      meanTemporalSecondDifference: meanTemporal, meanSpatialLumaEdge: meanSpatial,
      temporalToSpatialRatio: meanTemporal / meanSpatial,
    };
  }, { antialiasing, pose, seed, fixedTime });
}

export async function compareOrbit(currentPage, browser, errors, baselineDist) {
  const server = await preview({
    configFile: false, root: resolve(baselineDist, '..'), build: { outDir: resolve(baselineDist) },
    preview: { host: '127.0.0.1', port: 4184, strictPort: true },
  });
  try {
    const viewport = { width: 1920, height: 1080 };
    const { page, context } = await openEvidence(browser, 'http://127.0.0.1:4184', errors, viewport);
    try {
      requireHardware(await page.evaluate(() => window.renderLab.engine.renderer.capabilities));
      await currentPage.setViewportSize(viewport);
      const m2 = await sweep(page, true);
      const m3 = await sweep(currentPage, true, m2.pose);
      const m3WithoutMsaa = await sweep(currentPage, false, m2.pose);
      return { m2, m3, m3WithoutMsaa };
    } finally { await context.close(); }
  } finally { await server.close(); }
}
