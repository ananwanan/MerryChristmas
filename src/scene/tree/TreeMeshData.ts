import { Box3, BufferAttribute, BufferGeometry, Sphere, Vector3 } from 'three';
import { qualityPresets } from '../../settings/QualityPreset';
import { generateWood } from './BranchGeometry';
import { generateSnow, planSnow, type SnowPatch } from './BranchSnow';
import { createFoliage, type FoliageData } from './NeedleGeometry';
import type { TreeConfig } from './TreeConfig';

import { generateSkeleton } from './TreeGenerator';
import { TreeModel, type TreeModelData } from './TreeModel';

interface GeometryData {
  positions: Float32Array;
  colors: Float32Array;
  normals: Float32Array;
  uv: Float32Array;
  indices: Uint16Array | Uint32Array;
  min: number[];
  max: number[];
}

export type SnowPatchData = Omit<SnowPatch, 'branch'> & { branchId: number };

export interface TreeMeshData {
  config: Readonly<TreeConfig>;
  wood: GeometryData;
  snow?: GeometryData;
  foliage: FoliageData[];
  patches: SnowPatchData[];
  generated: number;
  logical: number;
  elapsedMs: number;
  model?: TreeModelData;
  signature: string;
}

function packGeometry(geometry: BufferGeometry): GeometryData {
  const data: GeometryData = {
    positions: geometry.getAttribute('position').array as Float32Array,
    colors: geometry.getAttribute('color').array as Float32Array,
    normals: geometry.getAttribute('normal').array as Float32Array,
    uv: geometry.getAttribute('uv').array as Float32Array,
    indices: geometry.getIndex()!.array as Uint16Array | Uint32Array,
    min: geometry.boundingBox!.min.toArray(),
    max: geometry.boundingBox!.max.toArray(),
  };
  geometry.dispose();
  return data;
}

export function unpackGeometry(data: GeometryData) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(data.positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(data.normals, 3));
  geometry.setAttribute('color', new BufferAttribute(data.colors, 3));
  geometry.setAttribute('uv', new BufferAttribute(data.uv, 2));
  geometry.setIndex(new BufferAttribute(data.indices, 1));
  geometry.boundingBox = new Box3(new Vector3().fromArray(data.min), new Vector3().fromArray(data.max));
  geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new Sphere());
  return geometry;
}

export function generateTreeMeshData(config: Readonly<TreeConfig>, reuse?: TreeModel, includeModel = true) {
  const begin = performance.now();
  const model = new TreeModel(config, reuse?.skeleton ?? generateSkeleton(config), reuse);
  const quality = qualityPresets[config.quality].tree;
  const wood = packGeometry(generateWood(model.skeleton, config, quality));
  const foliage = createFoliage(model.skeleton, config, quality);
  const patches = planSnow(model.skeleton, config);
  const snow = patches.length ? packGeometry(generateSnow(patches, quality.snowSegments)) : undefined;
  const packedModel = includeModel ? model.pack() : undefined;
  const data: TreeMeshData = {
    config, wood, snow, foliage: foliage.batches, generated: foliage.generated, logical: foliage.logical,
    patches: patches.map(({ branch, ...patch }) => ({ ...patch, branchId: branch.id })),
    model: packedModel, signature: model.signature, elapsedMs: performance.now() - begin,
  };
  return { data, model };
}

export function transferTreeBuffers(data: TreeMeshData) {
  const buffers: ArrayBuffer[] = [];
  const add = (...arrays: ArrayBufferView[]) => {
    for (const array of arrays) if (array.buffer instanceof ArrayBuffer) buffers.push(array.buffer);
  };
  for (const geometry of [data.wood, data.snow]) {
    if (geometry) add(geometry.positions, geometry.colors, geometry.normals, geometry.uv, geometry.indices);
  }
  for (const batch of data.foliage) add(batch.matrices, batch.colors);
  if (data.model) {
    const { skeleton, crown } = data.model;
    add(skeleton, crown.envelope, crown.cells, crown.samples);
  }
  return buffers;
}
