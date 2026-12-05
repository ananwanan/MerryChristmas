import { expect, test } from '@playwright/test';
import { Vector3 } from 'three';
import type { CameraProfile } from '../../../src/camera/CameraManager';
import { ChristmasNightCamera } from '../../../src/cinematic/ChristmasNight';

const pose = (x: number, z: number) => ({
  target: new Vector3(x, 2, 0), direction: new Vector3(0, .2, 1).normalize(),
  distance: (aspect: number) => z * Math.max(1, .67 / aspect),
});
const profile: CameraProfile = {
  defaultPreset: 'clearing',
  presets: { wide: pose(-1, 18), path: pose(0, 10), cinematic: pose(1, 9), clearing: pose(0, 7) },
  minDistance: .1, maxDistance: 90, minPolarAngle: 0, maxPolarAngle: Math.PI, near: .05, far: 100,
  constrain(position) { position.y = Math.max(3.8, position.y); },
};

test('film path is finite over the full duration and rebuilds for a portrait viewport', () => {
  const camera = new ChristmasNightCamera();
  const first = camera.sample(15, profile, 1.6, false).position.clone();
  for (let time = 0; time <= 90; time += .1) {
    const frame = camera.sample(time, profile, 1.6, false);
    expect(frame.position.toArray().every(Number.isFinite)).toBe(true);
    expect(frame.position.y).toBeGreaterThanOrEqual(3.8);
    expect(frame.focus).toBeGreaterThan(frame.near);
    expect(frame.fov).toBeGreaterThanOrEqual(33);
    expect(frame.fov).toBeLessThanOrEqual(38);
  }
  expect(camera.sample(15, profile, .5, false).position.distanceTo(first)).toBeGreaterThan(.5);
  expect(camera.sample(15, profile, 1.6, false).position.distanceTo(first)).toBeCloseTo(0, 8);
});
