import { expect, test } from '@playwright/test';
import { environmentConfig } from '../../src/scene/environment/EnvironmentConfig';
import { clearingRadius, EnvironmentLayout } from '../../src/scene/environment/EnvironmentLayout';
import { validateSettings } from '../../src/settings/SettingsManager';

test('bounds environment inputs and reads version-one settings', () => {
  const config = environmentConfig({
    seed: Infinity, terrainSize: -1, terrainDetail: 1e9, terrainRoughness: -0.2, snowCoverage: Number.NaN,
    forestDistance: Infinity, cottagePosition: [Infinity, NaN], moonPhase: -0.5,
    auroraIntensity: -2, auroraQuality: 999, cloudCoverage: -1, fogDensity: 99,
    quality: 'prototype' as 'High',
  });
  expect(config).toMatchObject({
    terrainSize: 84, terrainDetail: 1.4, terrainRoughness: 0, quality: 'High', snowCoverage: 0.96,
    moonPhase: 0, auroraIntensity: 0, auroraQuality: 2, cloudCoverage: 0, fogDensity: 0.085,
  });
  expect(config.forestDistance).toBeLessThanOrEqual(config.terrainSize / 2);
  expect(config.cottagePosition.every(Number.isFinite)).toBe(true);
  expect(validateSettings({ version: 1, exposure: 1.7, snowEnabled: false, environmentSeed: -17, fogDensity: NaN }))
    .toMatchObject({ exposure: 1.7, snowEnabled: false, environmentSeed: 0, fogDensity: 0.026, environmentEnabled: true });
});

test('layout, path, cabin footprint and forest stay deterministic across presets', () => {
  const layout = new EnvironmentLayout(environmentConfig({ seed: 59911 }));
  for (const quality of ['Low', 'Medium', 'High', 'Ultra'] as const) {
    const same = new EnvironmentLayout(environmentConfig({ seed: 59911, quality }));
    expect(same.signature).toBe(layout.signature);
    expect(same.trees).toEqual(layout.trees);
    expect(same.lanterns).toEqual(layout.lanterns);
    expect(same.terrain.heightAt(-3, 2)).toBe(layout.terrain.heightAt(-3, 2));
  }
  expect(new EnvironmentLayout(environmentConfig({ seed: 59912 })).signature).not.toBe(layout.signature);
  const { trees, path, cottage, terrain, entry } = layout;
  expect(trees.length).toBeGreaterThan(350);
  expect(new Set(trees.map(t => t.species)).size).toBe(3);
  const invalid = trees.find(tree =>
    ![tree.x, tree.y, tree.z, tree.angle, tree.height, tree.width].every(Number.isFinite) ||
    Math.hypot(tree.x, tree.z) < clearingRadius ||
    Math.hypot(tree.x - cottage.x, tree.z - cottage.z) < 4.7 ||
    path.distanceAt(tree.x, tree.z) < 1.53 ||
    Math.abs(tree.y - (terrain.heightAt(tree.x, tree.z) - 0.055)) > 1e-6);
  expect(invalid).toBeUndefined();
  expect(terrain.heightAt(0, 0)).toBeCloseTo(-0.023);
  expect(terrain.heightAt(cottage.x, cottage.z)).toBeCloseTo(terrain.cottageFloor);
  expect(path.distanceAt(entry.x, entry.z)).toBeLessThan(0.06);
  for (const [x, z] of [[-100, 12.5], [7, -12.5], [0, 0], [128, -128]]) {
    expect(Number.isFinite(terrain.heightAt(x, z))).toBe(true);
    const normal = terrain.normalAt(x, z);
    expect(normal.length()).toBeCloseTo(1);
    expect(normal.y).toBeGreaterThan(0);
  }
});
