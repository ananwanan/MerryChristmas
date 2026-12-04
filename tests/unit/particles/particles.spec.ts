import { expect, test } from '@playwright/test';
import { particleData, particleKinds } from '../../../src/particles/ParticleData';
import { RibbonPath } from '../../../src/particles/RibbonPath';
import { treeSnowVolumes } from '../../../src/particles/SnowVolume';
import { WindField, windPresets } from '../../../src/particles/WindField';
import { TreeModel } from '../../../src/scene/tree/TreeModel';
import { generateSkeleton } from '../../../src/scene/tree/TreeGenerator';
import { treeConfig } from '../../../src/scene/tree/TreeConfig';
import { qualityPresets } from '../../../src/settings/QualityPreset';
import { validateSettings } from '../../../src/settings/SettingsManager';

test('each emitter has a deterministic independent stream and bounded lifetime data', () => {
  for (const kind of particleKinds) {
    const a = particleData(20261204, kind, 20);
    expect(a).toEqual(particleData(20261204, kind, 20));
    expect(a).not.toEqual(particleData(20261205, kind, 20));
    expect(a.phase).toEqual(particleData(20261204, kind, 30).phase.slice(0, a.phase.length));
    expect(Array.from(a.phase).every((value, index) => index % 4 === 3 ? value >= 4 && value <= 19 : value >= 0 && value <= 1)).toBe(true);
    expect(Array.from(a.shape).every((value) => value >= 0 && value <= 1)).toBe(true);
  }
  expect(particleData(42, 'ribbon', 20)).not.toEqual(particleData(42, 'sparkles', 20));
  for (const kind of particleKinds) {
    const counts = Object.values(qualityPresets).map(({ particles }) => particles[kind]);
    expect([...counts].sort((a, b) => a - b)).toEqual(counts);
  }
});

test('the ribbon follows the actual crown with finite and evenly spaced samples', () => {
  const model = (patch = {}) => {
    const config = treeConfig({ ...patch, quality: 'Low' });
    return new TreeModel(config, generateSkeleton(config));
  };
  const normal = model();
  const path = new RibbonPath(normal);
  const slender = new RibbonPath(model({ crownProfile: 'Slender', crownWidth: 2.1 }));
  const differentSeed = new RibbonPath(model({ seed: 8 }));
  expect(new RibbonPath(normal, Infinity).samples).toEqual(path.samples);
  expect(slender.samples).not.toEqual(path.samples);
  expect(differentSeed.samples).not.toEqual(path.samples);
  expect(path.length).toBeGreaterThan(10);
  expect(Array.from(path.samples).every(Number.isFinite)).toBe(true);
  expect(path.point(NaN)).toEqual(path.point(0));
  expect(path.point(3)).toEqual(path.point(1));
  expect(path.point(1).distanceTo(normal.topAnchor)).toBeLessThan(0.15);
  for (let i = 1; i < path.count; i++) {
    const previous = path.point((i - 1) / (path.count - 1));
    const current = path.point(i / (path.count - 1));
    expect(current.distanceTo(previous)).toBeLessThan(path.length / (path.count - 1) * 1.01);
  }
  const height = 0.49 * normal.height;
  expect(normal.crownRadius(height, -0.02)).toBeCloseTo(normal.crownRadius(height, Math.PI * 2 - 0.02), 12);
  expect(normal.crownSurface(height, -1)!.distanceTo(normal.crownSurface(height, Math.PI * 2 - 1)!)).toBeLessThan(1e-12);
  const snow = treeSnowVolumes(normal.basePosition, normal.height, normal.maximumCrownRadius);
  expect(snow.far.bounds.containsBox(snow.mid.bounds)).toBe(true);
  expect(snow.near.floor).toBe(snow.mid.floor);
});

test('version one settings preserve legacy values and wind validates direction and strength', () => {
  const legacy = validateSettings({ version: 1, quality: 'Ultra', exposure: 1.28, bloom: false });
  expect(legacy).toMatchObject({ quality: 'Ultra', exposure: 1.28, bloom: false,
    particlesEnabled: true, snowEnabled: true, windStrength: windPresets.Breeze });
  expect(validateSettings({ version: 1, snowDensity: Infinity, windStrength: -1, magicIntensity: 4, particleSpeed: NaN,
    particleView: 'invalid', snowEnabled: 'false' })).toMatchObject({
    snowDensity: legacy.snowDensity, windStrength: 0, magicIntensity: 2, particleSpeed: 1,
    particleView: 'beauty', snowEnabled: true,
  });
  const wind = new WindField();
  wind.configure(windPresets.Calm, [0, 15]);
  expect(wind.direction).toEqual([0, 1]);
  expect(wind.strength).toBe(0);
  wind.configure(Infinity, [0, 0]);
  expect(wind.strength).toBe(windPresets.Breeze);
  expect(wind.direction).toEqual([0, 1]);
  wind.configure(windPresets.Flurry);
  expect(wind.strength).toBeGreaterThan(windPresets.Breeze);
});
