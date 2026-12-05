import { test, expect } from '@playwright/test';
import { CubicBezierCurve3, Vector3 } from 'three';
import { DecorationLayout } from '../../src/scene/decorations/DecorationLayout';
import { ribbon } from '../../src/scene/decorations/DecorationGeometry';
import { giftProgress } from '../../src/scene/decorations/Gifts';
import { EnvironmentLayout } from '../../src/scene/environment/EnvironmentLayout';
import { defaultEnvironmentConfig } from '../../src/scene/environment/EnvironmentConfig';
import { generateSkeleton } from '../../src/scene/tree/TreeGenerator';
import { treeConfig } from '../../src/scene/tree/TreeConfig';
import { TreeModel } from '../../src/scene/tree/TreeModel';
import { validateSettings } from '../../src/settings/SettingsManager';

test('decoration layout preserves placement across presets and uses independent seeds', () => {
  const config = treeConfig();
  const tree = new TreeModel(config, generateSkeleton(config));
  const environment = new EnvironmentLayout(defaultEnvironmentConfig);
  const first = new DecorationLayout(tree, 28, 'Classic Christmas', environment);
  const repeat = new DecorationLayout(tree, 28, 'Classic Christmas', environment);
  const different = new DecorationLayout(tree, 29, 'Classic Christmas', environment);
  const theme = new DecorationLayout(tree, 28, 'Winter Wonderland', environment);
  expect(first.signature).toBe(repeat.signature);
  expect(different.signature).not.toBe(first.signature);
  expect(theme.signature).not.toBe(first.signature);
  expect(theme.ornaments.map(item => item.id)).toEqual(first.ornaments.map(item => item.id));
  expect(first.star.equals(tree.topAnchor)).toBe(true);
  expect(first.ornaments.length).toBeGreaterThan(25);
  expect(new Set(first.ornaments.map(item => item.id)).size).toBe(first.ornaments.length);
  for (const [i, item] of first.ornaments.entries()) {
    expect(tree.candidates('ornament')).toContain(item.attachment);
    expect(tree.clearance(item.position)!).toBeGreaterThanOrEqual(item.radius);
    for (const other of first.ornaments.slice(i + 1)) {
      expect(item.position.distanceTo(other.position)).toBeGreaterThanOrEqual(item.radius + other.radius + 0.048);
    }
  }
  for (const gift of first.gifts) {
    const { position: { x, y, z }, bounds } = gift;
    if (!gift.support) expect(y).toBeCloseTo(environment.terrain.heightAt(x, z), 6);
    expect(Math.hypot(x - environment.characterSpawn.x, z - environment.characterSpawn.z)).toBeGreaterThan(0.4);
    expect(Math.hypot(x - environment.gifts.x, z - environment.gifts.z)).toBeLessThan(environment.gifts.radius);
    expect(first.gifts.filter(other => other !== gift && other.bounds.intersectsBox(bounds))).toHaveLength(0);
  }
});

test('ribbon mesh has finite positions, valid UVs, unit normals and nondegenerate triangles', () => {
  const curve = new CubicBezierCurve3(new Vector3(), new Vector3(0.16, 0, -0.02),
    new Vector3(0.20, 0.14, 0.024), new Vector3(0.007, 0.02, 0));
  const geometry = ribbon(curve, 0.05, 30);
  const { position, normal, uv } = geometry.attributes;
  const index = geometry.index!;
  expect([...position.array, ...normal.array, ...uv.array].every(Number.isFinite)).toBe(true);
  expect([...uv.array].every(value => value >= 0 && value <= 1)).toBe(true);
  for (let i = 0; i < position.count; i++) expect(new Vector3().fromBufferAttribute(normal, i).length()).toBeCloseTo(1);
  const read = (i: number) => new Vector3().fromBufferAttribute(position, index.getX(i));
  for (let i = 0; i < index.count; i += 3) {
    expect(read(i + 1).sub(read(i)).cross(read(i + 2).sub(read(i))).length()).toBeGreaterThan(0);
  }
  geometry.dispose();
});

test('settings remain version-one compatible and gift motion reverses continuously', () => {
  expect(validateSettings({ version: 1, decorationSeed: Infinity, fairyLightIntensity: NaN,
    decorationTheme: 'missing', fairyLightAnimation: 'invalid' })).toMatchObject({
    decorationsEnabled: true, decorationSeed: 20261206, fairyLightIntensity: 1,
    decorationTheme: 'Classic Christmas', fairyLightAnimation: 'Gentle Breathing',
  });
  const opening = { from: 0, since: 2, target: 1 as const };
  expect(giftProgress(opening, 1)).toBe(0);
  expect(giftProgress(opening, 3)).toBe(1);
  const midway = giftProgress(opening, 2.4);
  const closing = { from: midway, since: 2.4, target: 0 as const };
  expect(giftProgress(closing, 2.4)).toBe(midway);
  expect(giftProgress(closing, 3.4)).toBe(0);
});
