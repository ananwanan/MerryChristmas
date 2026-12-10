import { copyFile, mkdir, open, writeFile } from 'node:fs/promises';
import { execFileSync, spawnSync } from 'node:child_process';
import { withEvidence, requireHardware } from './render-evidence-shared.mjs';

const output = process.env.M9_OUTPUT_DIR ?? 'output/m9';
const gpu = !process.argv.includes('--software');
const analyzeOnly = process.argv.includes('--analyze');
const port = Number(process.env.M9_EVIDENCE_PORT ?? 4197);
await mkdir(output, { recursive: true });
if (!analyzeOnly) await withEvidence({ port, gpu, gpuArgs: [
  '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
], async run({ browser, platform }) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error' || message.type() === 'warning') console.warn(message.text()); });
  await page.goto(`http://127.0.0.1:${port}/?capture&captureAudio&scene=winter&quality=High`);
  await page.waitForFunction(() => window.renderLab && document.querySelector('canvas').dataset.rendered, undefined,
    { timeout: 55_000, polling: 200 }).catch(async error => {
    throw new Error(JSON.stringify(await page.evaluate(() => ({
      status: document.querySelector('#render-status').textContent, hidden: document.hidden, lab: !!window.renderLab,
    }))) + '\n' + error.message);
  });
  await page.evaluate(async () => {
    await window.renderLab.ready();
    window.renderLab.film.capture(0);
  });
  const renderer = await page.evaluate(() => window.renderLab.engine.renderer.capabilities);
  if (gpu) requireHardware(renderer);

  await page.locator('#audio-panel summary').click();
  await page.getByRole('button', { name: 'Enable Sound' }).click();
  await page.locator('#audio-panel summary').click();
  await page.waitForFunction(() => {
    const audio = window.renderLab.engine.audio.diagnostics();
    return audio.unlocked && audio.buffers >= 11 && audio.loading === 0;
  });

  const video = await open(output + '/christmas-night-with-audio.webm', 'w');
  let writes = Promise.resolve();
  let offset = 0;
  try {
    await page.exposeBinding('writeM9Chunk', (_source, base64) => {
      writes = writes.then(async () => {
        const bytes = Buffer.from(base64, 'base64');
        let written = 0;
        while (written < bytes.length) {
          const result = await video.write(bytes, written, bytes.length - written, offset);
          if (!result.bytesWritten) throw new Error('Could not write recording chunk');
          written += result.bytesWritten;
          offset += result.bytesWritten;
        }
      });
      return writes;
    });
    const result = await page.evaluate(async () => {
      const lab = window.renderLab;
      const canvas = document.querySelector('main > canvas');
      const film = document.querySelector('#film');
      const greeting = film.querySelector('.film-greeting');
      const composed = document.createElement('canvas');
      composed.width = canvas.clientWidth;
      composed.height = canvas.clientHeight;
      const frame = composed.getContext('2d');
      const video = composed.captureStream(0);
      const captureTrack = video.getVideoTracks()[0];
      const audio = lab.engine.audio.recordStream();
      const stream = new MediaStream([...video.getVideoTracks(), ...audio.getAudioTracks()]);
      const recorder = new MediaRecorder(stream, {
        mimeType: 'video/webm;codecs=vp8,opus', videoBitsPerSecond: 6_000_000, audioBitsPerSecond: 128_000,
      });
      const chunks = [];
      recorder.ondataavailable = ({ data }) => {
        if (data.size) chunks.push(data);
      };
      const writeChunk = data => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const delimiter = ';base64,';
          const start = reader.result.indexOf(delimiter);
          if (start < 0) { reject(new Error('Recorder chunk did not encode as base64')); return; }
          window.writeM9Chunk(reader.result.slice(start + delimiter.length)).then(resolve, reject);
        };
        reader.onerror = reject;
        reader.readAsDataURL(data);
      });
      const stopped = new Promise((resolve, reject) => {
        recorder.onstop = resolve;
        recorder.onerror = reject;
      });
      const origin = performance.now();
      const chapters = [];
      const cues = [];
      const samples = [];
      const off = lab.engine.film.timeline.subscribe(cue => cues.push({
        id: cue.id, film: cue.time, elapsedMs: performance.now() - origin,
      }));
      let previousChapter;
      let lastSample = -1;
      let previousFrame = -Infinity;
      let renderRequest;
      let finalFrame = false;
      const compose = now => {
        renderRequest = requestAnimationFrame(compose);
        const timeline = lab.engine.film.timeline;
        const complete = timeline.state === 'complete';
        if (now - previousFrame < 1000 / 30 - 1 && (!complete || finalFrame)) return;
        previousFrame = Math.max(now - 18, previousFrame + 1000 / 30);
        if (finalFrame) { captureTrack.requestFrame(); return; }
        frame.globalAlpha = 1;
        frame.drawImage(canvas, 0, 0, composed.width, composed.height);
        frame.fillStyle = '#030611';
        frame.globalAlpha = lab.engine.film.fade;
        frame.fillRect(0, 0, composed.width, composed.height);
        frame.globalAlpha = lab.engine.film.greeting;
        for (const line of greeting.children) {
          const style = getComputedStyle(line);
          const bounds = line.getBoundingClientRect();
          frame.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
          frame.fillStyle = style.color;
          frame.textAlign = 'center';
          frame.textBaseline = 'middle';
          frame.shadowBlur = 14;
          frame.shadowColor = '#0e101d';
          frame.fillText(line.textContent, bounds.x + bounds.width / 2, bounds.y + bounds.height / 2, composed.width * .92);
          frame.shadowBlur = 0;
        }
        captureTrack.requestFrame();
        finalFrame = complete;
        if (previousChapter !== timeline.chapter.title) {
          previousChapter = timeline.chapter.title;
          chapters.push({ title: previousChapter, film: timeline.time });
        }
        if (timeline.time - lastSample >= .25) {
          lastSample = timeline.time;
          const state = lab.engine.audio.diagnostics();
          samples.push({ film: timeline.time, music: state.musicTime, driftMs: state.driftMs, voices: state.active, spatial: state.spatial });
        }
      };
      try {
        recorder.start(2000);
        frame.fillStyle = '#080d17';
        frame.fillRect(0, 0, composed.width, composed.height);
        captureTrack.requestFrame();
        // Let both recorder tracks emit packets before the first film frame.
        await new Promise(resolve => setTimeout(resolve, 250));
        lab.film.play();
        renderRequest = requestAnimationFrame(compose);
        await new Promise((resolve, reject) => {
          const deadline = setTimeout(() => reject(new Error('Film did not complete in 120 seconds')), 120000);
          const end = lab.engine.film.timeline.onComplete(() => {
            end();
            clearTimeout(deadline);
            setTimeout(resolve, 720);
          });
        });
      } finally {
        off();
        cancelAnimationFrame(renderRequest);
        if (recorder.state !== 'inactive') recorder.stop();
        await stopped;
        for (const chunk of chunks) await writeChunk(chunk);
        video.getTracks().forEach(track => track.stop());
      }
      return { chapters, cues, samples, audio: lab.engine.audio.diagnostics(), elapsedMs: performance.now() - origin,
        fps: 30, width: composed.width, height: composed.height };
    });
    if (errors.length) throw new Error(errors.join('\n'));
    if (offset < 100_000 || result.chapters.length !== 7 || result.cues.length !== 8 || result.audio.failed ||
        !result.samples.some(sample => sample.music > 0)) throw new Error('Incomplete film or audio evidence');
    const drift = result.samples.flatMap(sample => sample.driftMs === null ? [] : [Math.abs(sample.driftMs)]).sort((a, b) => a - b);
    const quantile = p => drift.length ? drift[Math.floor((drift.length - 1) * p)] : null;
    await writeFile(output + '/audio-sync-report.json', JSON.stringify({
      platform, renderer: renderer.gpu, clock: 'Internal Web Audio clock vs visual timeline, excluding display and speaker latency',
      recording: 'One MediaRecorder captures the application mixer and rendered canvas; fade and greeting use the live film state and DOM typography',
      driftMs: { sampledP50: quantile(.5), sampledP95: quantile(.95), sampledP99: quantile(.99), frameMax: result.audio.maxDriftMs },
      ...result,
    }, null, 2) + '\n');
  } finally {
    await video.close();
    await page.close();
  }
}});
const ffmpeg = process.env.M9_FFMPEG;
if (ffmpeg) {
  const input = output + '/christmas-night-with-audio.webm';
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-i', input, '-c:v', 'libx264', '-crf', '19', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', output + '/christmas-night-with-audio.mp4'], { stdio: 'inherit' });
  for (const name of ['score', 'explore']) {
    execFileSync(ffmpeg, ['-v', 'error', '-y', '-i', `public/audio/${name}.mp3`,
      output + (name === 'score' ? '/christmas-score.wav' : '/explore-music.wav')]);
  }
  const analysis = spawnSync(ffmpeg, ['-i', input, '-af', 'astats=metadata=0:reset=0,ebur128=peak=true', '-f', 'null', '-'],
    { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 });
  if (analysis.status !== 0) throw new Error(analysis.stderr);
  await writeFile(output + '/audio-mix-report.txt', analysis.stderr);
  const overall = analysis.stderr.split('] Overall').at(-1);
  const read = (pattern, source = overall) => {
    const match = source.match(pattern);
    return match ? Number(match[1]) : null;
  };
  const decodedSamples = read(/Number of samples:\s+(\d+)/);
  const audioRate = read(/Audio: opus, (\d+) Hz/, analysis.stderr);
  await writeFile(output + '/audio-mix-report.json', JSON.stringify({
    source: input, decodedSamples, audioRate, seconds: decodedSamples && audioRate ? decodedSamples / audioRate : null,
    samplePeakDbfs: read(/Peak level dB:\s+(-?[\d.]+)/), rmsDbfs: read(/RMS level dB:\s+(-?[\d.]+)/),
    integratedLufs: read(/I:\s+(-?[\d.]+) LUFS/), loudnessRangeLu: read(/LRA:\s+([\d.]+) LU/),
    truePeakDbfs: read(/Peak:\s+(-?[\d.]+) dBFS/),
  }, null, 2) + '\n');
}
await copyFile('docs/validation/m9-audio.json', output + '/audio-resource-report.json');
