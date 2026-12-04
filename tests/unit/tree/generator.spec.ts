import { expect, test } from '@playwright/test';
import { Box3, Matrix4, Vector3 } from 'three';
import { qualityPresets } from '../../../src/settings/QualityPreset';
import { planSnow } from '../../../src/scene/tree/BranchSnow';
import { createNeedleGeometry, needleOrigin } from '../../../src/scene/tree/NeedleGeometry';
import { SeededRandom } from '../../../src/scene/tree/SeededRandom';
import { treeConfig, type TreeConfig } from '../../../src/scene/tree/TreeConfig';
import { generateSkeleton } from '../../../src/scene/tree/TreeGenerator';
import { generateTreeMeshData, transferTreeBuffers, unpackGeometry } from '../../../src/scene/tree/TreeMeshData';
import { TreeModel } from '../../../src/scene/tree/TreeModel';
import { branchFrame, frameAt, radiusAt, TreeSkeleton } from '../../../src/scene/tree/TreeSkeleton';

test('seeds fork reproducibly and invalid parameters are rejected', () => {
  const rng = new SeededRandom(9);
  const substream = () => {
    const fork = rng.fork(3);
    return [fork.integer(3, 7), fork.range(-4, 6), fork.centered(), ...fork.vector(new Vector3()).toArray()];
  };
  const sample = substream();
  rng.float();
  expect(substream()).toEqual(sample);
  expect(rng.fork(4).float()).not.toBe(rng.fork(3).float());
  expect(new Vector3(...sample.slice(3)).length()).toBeCloseTo(1);
  for (const patch of [
    { height: Infinity }, { needleDensity: NaN }, { trunkRadius: -0.1 }, { seed: -1 }, { seed: 0.25 },
    { branchLevels: 1000 }, { primaryBranchDensity: 1000 }, { secondaryBranchDensity: 0 }, { tertiaryBranchDensity: 3.5 },
    { quality: '__proto__' }, { crownProfile: 'unknown' }, { foliagePartition: false }, { typo: 2 },
  ]) expect(() => treeConfig(patch as Partial<TreeConfig>)).toThrow(RangeError);
});

test('hierarchy, orthonormal frames and geometry limits hold at the configured extremes', () => {
  const config = treeConfig({
    seed: 0xffffffff, height: 8, crownWidth: 5, trunkRadius: 0.23, branchAngleVariation: 0.8,
    primaryBranchDensity: 24, secondaryBranchDensity: 15, tertiaryBranchDensity: 9,
  });
  const skeleton = generateSkeleton(config);
  const frame = branchFrame();
  expect(skeleton.branches.length).toBeLessThanOrEqual(1 + 24 * 8 * (1 + 17 * 11));
  expect(skeleton.branches.length).toBe(skeleton.byId.size);
  const seen = new Set<number>();
  for (const branch of skeleton.branches) {
    if (branch.parentId !== null) {
      const parent = skeleton.byId.get(branch.parentId)!;
      if (!seen.has(parent.id) || branch.level !== parent.level + 1 ||
        branch.curve.v0.distanceTo(parent.curve.getPoint(branch.parentT)) > 1e-9) {
        throw new Error('Invalid parent connection: ' + branch.id);
      }
    }
    seen.add(branch.id);
    if (!(branch.length > 0 && branch.radius > branch.tipRadius && branch.tipRadius > 0)) {
      throw new Error('Invalid length or taper: ' + branch.id);
    }
    for (const t of [0, 0.5, 1]) {
      frameAt(branch, t, frame);
      const { tangent, side, up } = frame;
      if (![tangent.lengthSq(), side.lengthSq(), up.lengthSq()].every((value) => Math.abs(1 - value) < 1e-8) ||
        ![tangent.dot(side), side.dot(up), tangent.dot(up)].every((value) => Math.abs(value) < 1e-8) ||
        !skeleton.bounds.containsPoint(branch.curve.getPoint(t))) {
        throw new Error('Invalid frame or bounds: ' + branch.id);
      }
    }
  }
  const reduced = generateSkeleton(treeConfig({ branchLevels: 1 }));
  expect(reduced.counts.slice(2)).toEqual([0, 0]);
  expect(reduced.trunk.curve.v3.y).toBe(4.5);
});

test('geometry buffers, finite normals and attached needle transforms survive worker transfer', () => {
  const config = treeConfig({ quality: 'Low' });
  const { data, model } = generateTreeMeshData(config);
  const clone = structuredClone(data, { transfer: transferTreeBuffers(data) });
  expect(data.wood.positions.byteLength).toBe(0);
  for (const chunk of [clone.wood, clone.snow!]) {
    for (const array of [chunk.positions, chunk.normals, chunk.colors, chunk.uv]) expect(array.every(Number.isFinite)).toBe(true);
    expect(chunk.indices.every((index) => index < chunk.positions.length / 3)).toBe(true);
    const geometry = unpackGeometry(chunk);
    const position = geometry.getAttribute('position');
    const point = new Vector3();
    for (let i = 0; i < position.count; i += 97) {
      if (!geometry.boundingBox!.containsPoint(point.fromBufferAttribute(position, i))) throw new Error('Vertex outside geometry bounds');
    }
    geometry.dispose();
  }
  expect(clone.generated).toBeLessThanOrEqual(qualityPresets.Low.tree.needleBudget);
  const matrix = new Matrix4();
  for (const batch of clone.foliage) {
    expect(batch.matrices.every(Number.isFinite)).toBe(true);
    expect(batch.colors.every(Number.isFinite)).toBe(true);
    expect(batch.farCount).toBeLessThan(batch.matrices.length / 16);
    const sample = new Vector3();
    const bounds = new Box3(new Vector3().fromArray(batch.bounds[0]), new Vector3().fromArray(batch.bounds[1]));
    for (let i = 0; i < batch.matrices.length; i += 16 * 197) {
      matrix.fromArray(batch.matrices, i);
      sample.setFromMatrixPosition(matrix);
      if (!bounds.containsPoint(sample) || !(matrix.determinant() > 0) || !(model.clearance(sample)! < 0.065)) {
        throw new Error('Invalid needle transform or branch proximity');
      }
    }
  }
  const twig = model.skeleton.branches.find((branch) => branch.level === 3)!;
  const root = needleOrigin(twig, 0.56, 0.72, branchFrame(), new Vector3());
  expect(root.distanceTo(twig.curve.getPoint(0.56))).toBeCloseTo(radiusAt(twig, 0.56) * 0.86);
  const macro = createNeedleGeometry(3);
  const distant = createNeedleGeometry(0);
  expect(macro.getIndex()!.count).toBeGreaterThan(distant.getIndex()!.count);
  expect(macro.boundingBox!.max.z - macro.boundingBox!.min.z).toBeGreaterThan(0);
  macro.dispose();
  distant.dispose();
});

test('determinism, crown and attachment queries are stable across the tree model boundary', () => {
  const config = treeConfig({ quality: 'Low' });
  const first = generateTreeMeshData(config);
  const second = generateTreeMeshData(config, first.model, false);
  const highConfig = treeConfig({ quality: 'High' });
  const high = generateSkeleton(highConfig);
  expect(first.model.signature).toBe(second.model.signature);
  expect(first.data.foliage[0].matrices.subarray(0, 160)).toEqual(second.data.foliage[0].matrices.subarray(0, 160));
  expect(first.model.skeleton.pack()).toEqual(high.pack());
  const otherSeed = generateSkeleton(treeConfig({ seed: 2 }));
  expect(otherSeed.trunk.curve.v3.equals(first.model.topAnchor)).toBe(false);
  const slender = new TreeModel(treeConfig({ crownProfile: 'Slender' }), generateSkeleton(treeConfig({ crownProfile: 'Slender' })));
  expect(slender.maximumCrownRadius).toBeLessThan(first.model.maximumCrownRadius);
  const clone = structuredClone(first.data.model!);
  const model = new TreeModel(config, TreeSkeleton.unpack(clone.skeleton), undefined, clone);
  expect(model.signature).toBe(first.model.signature);
  expect(model.topAnchor.y).toBe(config.height);
  expect(model.basePosition.toArray()).toEqual([0, 0, 0]);
  expect(model.crownRadius(1, 0)).toBeGreaterThan(0.4);
  expect(model.crownSurface(2, 0)!.distanceTo(model.crownSurface(2, Math.PI * 2)!)).toBeLessThan(1e-9);
  expect(model.crownSurface(-1, 0)).toBeUndefined();
  expect(model.clearance(new Vector3(1000, 1000, 1000))).toBe(0.24);
  expect(model.candidates('light').length).toBeGreaterThan(0);
  expect(model.candidates('ornament').length).toBeGreaterThan(0);
  for (const point of model.attachments) {
    const branch = model.skeleton.byId.get(point.branchId)!;
    expect(point.position.distanceTo(branch.curve.getPoint(point.type === 'light' ? 0.92 : 0.76))).toBeCloseTo(radiusAt(branch, point.type === 'light' ? 0.92 : 0.76));
    const tip = model.branchTip(branch.id)!;
    const world = model.branchPosition(branch.id, 1, new Matrix4().makeTranslation(1, 2, 3))!;
    expect(world.distanceTo(tip.add(new Vector3(1, 2, 3)))).toBeLessThan(1e-9);
  }
  const thin = planSnow(model.skeleton, config);
  expect(planSnow(model.skeleton, treeConfig({ snowCoverage: 0 }))).toHaveLength(0);
  expect(planSnow(model.skeleton, treeConfig({ snowCoverage: 0.52 })).length).toBeGreaterThan(thin.length);
  expect(thin.every((patch) => patch.branch.level >= 2 && patch.start > 0 && patch.end < 1)).toBe(true);
});
