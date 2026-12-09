import { expect, test } from '@playwright/test';
import { validateSettings } from '../../../src/settings/SettingsManager';
import { AudioAssets, manifest } from '../../../src/audio/AudioAssets';
import { cueSounds, playbackOffset } from '../../../src/audio/AudioTransport';
import { CinematicTimeline, markers } from '../../../src/cinematic/CinematicTimeline';

test('old settings retain visual preferences and validate all audio controls', () => {
  const settings = validateSettings({ version: 1, quality: 'Low', masterVolume: Infinity, musicVolume: 2,
    spatialVolume: -1, sfxVolume: '0.4', masterMuted: true, audioEnabled: 1 });
  expect(settings).toMatchObject({ quality: 'Low', audioEnabled: false, masterVolume: .8,
    musicVolume: 1, spatialVolume: 0, sfxVolume: .65, masterMuted: true, uiMuted: true });
});

test('score transport clamps endpoints and shares the production timeline', () => {
  const timeline = new CinematicTimeline();
  expect(manifest.score.seconds).toBe(timeline.duration);
  expect(playbackOffset(89.5, .75, timeline.duration, false)).toBe(90);
  expect(playbackOffset(89.5, .75, timeline.duration, true)).toBe(.25);
  expect(playbackOffset(45, 0, timeline.duration, false)).toBe(45);
  expect(Object.keys(cueSounds)).toEqual(markers.slice(1, -1).map(marker => marker.id));
  timeline.seek(77);
  const revision = timeline.transportRevision;
  timeline.play();
  timeline.advance(.5);
  expect(timeline.transportRevision).toBe(revision);
  timeline.pause();
  expect(timeline.transportRevision).toBeGreaterThan(revision);
  timeline.loop = true;
  timeline.seek(89.9);
  timeline.play();
  timeline.advance(.2);
  expect(timeline.time).toBeCloseTo(.1);
});

test('asset requests coalesce and disposal suppresses an in-progress decoder', async () => {
  const saved = globalThis.fetch;
  let requests = 0;
  let aborted = false;
  let decoded!: (value: AudioBuffer) => void;
  let decoding!: () => void;
  const entered = new Promise<void>(resolve => { decoding = resolve; });
  globalThis.fetch = async (_url, options) => {
    requests++;
    options?.signal?.addEventListener('abort', () => { aborted = true; });
    return new Response(new Uint8Array([1, 2, 3]));
  };
  try {
    const context = { decodeAudioData: () => new Promise<AudioBuffer>(resolve => { decoded = resolve; decoding(); }) };
    const assets = new AudioAssets(context as unknown as AudioContext);
    const first = assets.load('score');
    expect(assets.load('score')).toBe(first);
    await entered;
    assets.dispose();
    expect(aborted).toBe(true);
    decoded({ duration: 90 } as AudioBuffer);
    expect(await first).toBeUndefined();
    expect(assets.buffers.size).toBe(0);
    expect(requests).toBe(1);
  } finally {
    globalThis.fetch = saved;
  }
});
