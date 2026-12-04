import { expect, test } from '@playwright/test';
import { Time } from '../../src/core/Time';
import { ResourceManager } from '../../src/resources/ResourceManager';
import { SceneManager } from '../../src/scene/SceneManager';
import { SettingsManager, validateSettings } from '../../src/settings/SettingsManager';
import { qualityPresets } from '../../src/settings/QualityPreset';
import { Scene } from 'three';

test('time resets its baseline on resume and clamps stalls', () => {
  const time = new Time();
  time.setPaused(false);
  time.tick(1000);
  expect(time.deltaTime).toBe(0);
  time.tick(1020);
  expect(time.deltaTime).toBeCloseTo(0.02);
  time.setPaused(true);
  time.tick(9000);
  expect(time.frameIndex).toBe(2);
  time.setPaused(false);
  time.tick(10000);
  expect(time.deltaTime).toBe(0);
  time.timeScale = 0.5;
  time.tick(12000);
  expect(time.deltaTime).toBeCloseTo(0.05);
  expect(time.elapsedTime).toBeCloseTo(0.07);
});

test('quality presets and versioned settings stay bounded and resettable', () => {
  expect(Object.keys(qualityPresets)).toEqual(['Low', 'Medium', 'High', 'Ultra']);
  expect(qualityPresets.Ultra.shadowSize).toBeGreaterThan(qualityPresets.High.shadowSize);
  const settings = new SettingsManager(false);
  const defaults = settings.current;
  expect(validateSettings({ version: 2, quality: 'Low' })).toEqual(defaults);
  expect(validateSettings({ version: 1, quality: '__proto__', exposure: 99, radius: Infinity }))
    .toMatchObject({ quality: 'High', exposure: 2, radius: defaults.radius });
  settings.update({ quality: 'Low', bloom: false });
  settings.reset();
  expect(settings.current).toEqual(defaults);
});

test('failed scene initialization disposes shared resources exactly once', () => {
  const owner = new ResourceManager();
  const manager = new SceneManager();
  const released: string[] = [];
  const shared = { dispose: () => released.push('shared') };
  const next = {
    scene: new Scene(),
    initialize() {
      owner.own(shared);
      owner.own(shared);
      owner.defer(() => released.push('local'));
      throw new Error('partial initialization');
    },
    update() {},
    restore() {},
    dispose: () => owner.dispose(),
  };
  expect(() => manager.switchTo(next)).toThrow('partial initialization');
  expect(manager.current).toBeUndefined();
  owner.dispose();
  owner.own(shared);
  owner.own({ dispose: () => released.push('late') });
  expect(released).toEqual(['local', 'shared', 'late']);
});
