import {
  Box3, Box3Helper, Frustum, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, Sphere, Vector3,
  type LineBasicMaterial, type PerspectiveCamera,
} from 'three';
import { ResourceManager } from '../../resources/ResourceManager';
import { qualityPresets } from '../../settings/QualityPreset';
import type { SnowPatch } from './BranchSnow';
import { createNeedleGeometry } from './NeedleGeometry';
import { createTreeOverlay, defaultTreeDebug, type TreeDebugOptions } from './TreeDebug';
import type { createTreeMaterials } from './TreeMaterials';
import { unpackGeometry, type TreeMeshData } from './TreeMeshData';
import { TreeModel } from './TreeModel';
import { TreeSkeleton } from './TreeSkeleton';

export interface FoliageBatch {
  readonly close: InstancedMesh;
  readonly far: InstancedMesh;
  readonly bounds: Box3;
  near: boolean;
}

export class ChristmasTree {
  readonly group = new Group();
  readonly model: TreeModel;
  readonly patches: readonly SnowPatch[];
  readonly generationMs: number;
  readonly assemblyMs: number;
  readonly generatedNeedles: number;
  readonly logicalNeedles: number;
  private readonly owner = new ResourceManager();
  private readonly wood: Mesh;
  private readonly snow?: Mesh;
  private readonly batches: readonly FoliageBatch[];
  private readonly frustum = new Frustum();
  private readonly projection = new Matrix4();
  private readonly localEye = new Vector3();
  private debug = defaultTreeDebug;
  private overlay?: Group;
  private overlayOwner?: ResourceManager;
  private visibleBatches = 0;
  private closeBatches = 0;
  private renderedNeedles = 0;

  constructor(data: TreeMeshData, materials: ReturnType<typeof createTreeMaterials>, reuse?: TreeModel) {
    const begin = performance.now();
    const { config } = data;
    const { tree: quality, foliageDetail } = qualityPresets[config.quality];
    try {
      const skeleton = data.model ? TreeSkeleton.unpack(data.model.skeleton) : reuse?.skeleton;
      if (!skeleton) throw new Error('Tree generation data is missing its skeleton');
      this.model = new TreeModel(config, skeleton, reuse, data.model ?? { signature: data.signature });
      const woodGeometry = this.owner.own(unpackGeometry(data.wood));
      this.wood = new Mesh(woodGeometry, materials.bark);
      this.wood.castShadow = this.wood.receiveShadow = true;
      this.group.add(this.wood);
      const close = this.owner.own(createNeedleGeometry(quality.needleRings));
      const far = this.owner.own(createNeedleGeometry(0));
      this.batches = data.foliage.map((batch) => {
        const bounds = new Box3(new Vector3().fromArray(batch.bounds[0]), new Vector3().fromArray(batch.bounds[1]));
        const first = this.owner.own(new InstancedMesh(close, materials.needles[foliageDetail], 0));
        const distant = this.owner.own(new InstancedMesh(far, materials.needles[Math.min(foliageDetail, 1)], 0));
        first.instanceMatrix = distant.instanceMatrix = new InstancedBufferAttribute(batch.matrices, 16);
        first.instanceColor = distant.instanceColor = new InstancedBufferAttribute(batch.colors, 3);
        first.count = batch.matrices.length / 16;
        distant.count = batch.farCount;
        const sphere = bounds.getBoundingSphere(new Sphere());
        // Select the near representation on the first camera update.
        distant.visible = false;
        for (const mesh of [first, distant]) {
          mesh.boundingBox = bounds;
          mesh.boundingSphere = sphere;
          mesh.receiveShadow = true;
          mesh.castShadow = quality.foliageShadows;
        }
        return { close: first, far: distant, bounds, near: true };
      });
      this.generatedNeedles = data.generated;
      this.logicalNeedles = data.logical;
      for (const batch of this.batches) this.group.add(batch.close, batch.far);
      this.patches = data.patches.map(({ branchId, ...patch }) => ({ ...patch, branch: skeleton.byId.get(branchId)! }));
      if (data.snow) {
        const snowGeometry = this.owner.own(unpackGeometry(data.snow));
        this.snow = new Mesh(snowGeometry, materials.snow);
        this.snow.castShadow = this.snow.receiveShadow = true;
        this.group.add(this.snow);
        this.model.bounds.union(snowGeometry.boundingBox!);
      }
      this.model.bounds.union(woodGeometry.boundingBox!);
      for (const batch of this.batches) this.model.bounds.union(batch.bounds);
      this.generationMs = data.elapsedMs;
      this.assemblyMs = performance.now() - begin;
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  configureDebug(options: TreeDebugOptions) {
    if (options.overlay !== this.debug.overlay) {
      this.overlay?.removeFromParent();
      this.overlayOwner?.dispose();
      this.overlayOwner = new ResourceManager();
      this.overlay = createTreeOverlay(this.overlayOwner, this.model, options.overlay, this.batches);
      this.group.add(this.overlay);
    }
    this.debug = { ...options };
    this.wood.visible = options.wood;
    if (this.snow) this.snow.visible = options.snow;
  }

  update(camera: PerspectiveCamera, fixedLod = false) {
    const config = this.model.config;
    const { lodDistance, foliageShadows } = qualityPresets[config.quality].tree;
    this.group.updateWorldMatrix(true, false);
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      .multiply(this.group.matrixWorld));
    this.localEye.setFromMatrixPosition(camera.matrixWorld);
    this.group.worldToLocal(this.localEye);
    this.visibleBatches = this.closeBatches = this.renderedNeedles = 0;
    let shadowChanged = false;
    for (const [index, batch] of this.batches.entries()) {
      const distance = batch.bounds.distanceToPoint(this.localEye) / (config.height / 4.5);
      const near = distance < lodDistance * (fixedLod ? 1 : batch.near ? 1.13 : .87);
      if (batch.near !== near) {
        batch.near = near;
        shadowChanged ||= foliageShadows && this.debug.needles;
      }
      batch.close.visible = this.debug.needles && batch.near;
      batch.far.visible = this.debug.needles && !batch.near;
      const mesh = batch.near ? batch.close : batch.far;
      if (mesh.visible && this.frustum.intersectsSphere(mesh.boundingSphere!)) {
        this.visibleBatches++;
        this.closeBatches += Number(batch.near);
        this.renderedNeedles += mesh.count;
      }
      if (this.debug.overlay === 'lod') {
        const helper = this.overlay!.children[index] as Box3Helper;
        (helper.material as LineBasicMaterial).color.setHex(batch.near ? 0x78dbbc : 0xe8a86c);
      }
    }
    return shadowChanged;
  }

  get statistics() {
    const { config, skeleton, bounds } = this.model;
    return {
      seed: config.seed, signature: this.model.signature, height: config.height,
      width: Math.max(bounds.max.x - bounds.min.x, bounds.max.z - bounds.min.z),
      primary: skeleton.counts[1], secondary: skeleton.counts[2], tertiary: skeleton.counts[3],
      logicalNeedles: this.logicalNeedles, generatedNeedles: this.generatedNeedles, renderedNeedles: this.renderedNeedles,
      snowPatches: this.patches.length, attachments: this.model.attachments.length, generationMs: this.generationMs,
      assemblyMs: this.assemblyMs,
      visibleBatches: this.visibleBatches, closeBatches: this.closeBatches,
      farBatches: this.visibleBatches - this.closeBatches, quality: config.quality,
    };
  }

  releaseGraphics() {
    // Remove Three's pre-loss instance-buffer listeners before it creates a new GL state.
    // Instance data stays in CPU buffers and is uploaded again as each batch is visited.
    for (const { close, far } of this.batches) {
      close.dispose();
      far.dispose();
    }
  }

  dispose() {
    this.group.removeFromParent();
    this.group.clear();
    this.overlayOwner?.dispose();
    this.owner.dispose();
  }
}
