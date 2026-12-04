import { Box3, MathUtils, Matrix4, Vector3 } from 'three';
import { treeAlgorithmVersion } from './TreeGenerator';
import { branchFrame, frameAt, radiusAt, type TreeSkeleton } from './TreeSkeleton';
import type { TreeConfig } from './TreeConfig';

export interface TreeAttachment {
  readonly id: string;
  readonly branchId: number;
  readonly position: Vector3;
  readonly normal: Vector3;
  readonly tangent: Vector3;
  readonly radius: number;
  readonly height: number;
  readonly type: 'light' | 'ornament';
  /** Estimated free sphere at the proposed center, in meters. */
  readonly clearance: number;
  readonly proposedCenter: Vector3;
}

type Sample = { position: Vector3; radius: number };
interface CrownData {
  envelope: Float32Array;
  maximumRadius: number;
  bounds: [number[], number[]];
  cells: Float64Array;
  samples: Float64Array;
}

export interface TreeModelData {
  crown: CrownData;
  skeleton: Float64Array;
  signature: string;
  attachments: readonly TreeAttachment[];
}
const tau = Math.PI * 2;
const angles = 48;
const heights = 64;
const cell = 0.12;
const maxClearance = 0.24;

/** Bounding spheres over sampled wood and needle-bearing shoots in tree-local meters. */
class CrownSamples {
  readonly envelope: Float32Array = new Float32Array(angles * heights);
  readonly bounds = new Box3();
  readonly maximumRadius: number;
  private readonly grid = new Map<number, Sample[] | readonly [start: number, count: number]>();
  private packed?: Float64Array;

  constructor(skeleton: TreeSkeleton, config: Readonly<TreeConfig>, data?: CrownData) {
    if (data) {
      this.envelope = data.envelope;
      this.maximumRadius = data.maximumRadius;
      this.bounds.min.fromArray(data.bounds[0]);
      this.bounds.max.fromArray(data.bounds[1]);
      this.packed = data.samples;
      for (let i = 0; i < data.cells.length; i += 3) {
        this.grid.set(data.cells[i], [data.cells[i + 1], data.cells[i + 2]]);
      }
      return;
    }
    const center = new Vector3();
    const min = new Vector3();
    const max = new Vector3();
    let maxRadius = 0;
    for (const branch of skeleton.branches) {
      const steps = branch.level === 0 ? 45 : Math.max(2, Math.ceil(branch.length / 0.058));
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const position = branch.curve.getPoint(t);
        const wood = radiusAt(branch, t, config.trunkTaper);
        const needles = branch.level > 0 && t >= (branch.level === 1 ? 0.34 : 0.12);
        const radius = wood + (needles ? config.needleLength * 0.96 : 0);
        const key = this.key(Math.floor(position.x / cell), Math.floor(position.y / cell), Math.floor(position.z / cell));
        const entry = this.grid.get(key) as Sample[] | undefined;
        if (entry) entry.push({ position, radius });
        else this.grid.set(key, [{ position, radius }]);
        this.bounds.expandByPoint(min.copy(position).addScalar(-radius));
        this.bounds.expandByPoint(max.copy(position).addScalar(radius));
        skeleton.trunk.curve.getPoint(MathUtils.clamp(position.y / config.height, 0, 1), center);
        const x = position.x - center.x, z = position.z - center.z;
        const distance = Math.hypot(x, z);
        maxRadius = Math.max(maxRadius, distance + radius);
        const angle = MathUtils.euclideanModulo(Math.atan2(z, x), tau);
        const azimuthBin = Math.round(angle / tau * angles);
        const spread = Math.min(angles / 2, 2 + Math.ceil(radius * angles / (tau * Math.max(distance, 0.02))));
        const heightBin = position.y / config.height * (heights - 1);
        const layers = 1.45 + radius / config.height * heights;
        for (let y = Math.max(0, Math.ceil(heightBin - layers)); y < heights && y <= heightBin + layers; y++) {
          for (let offset = -spread; offset <= spread; offset++) {
            const bin = MathUtils.euclideanModulo(azimuthBin + offset, angles);
            const attenuation = 1 - 0.17 * (offset / spread) ** 2 - 0.18 * ((y - heightBin) / layers) ** 2;
            const index = y * angles + bin;
            this.envelope[index] = Math.max(this.envelope[index], (distance + radius) * attenuation);
          }
        }
      }
    }
    this.maximumRadius = maxRadius;
  }

  radius(heightRatio: number, azimuth?: number) {
    if (heightRatio < 0 || heightRatio > 1) return 0;
    const y = heightRatio * (heights - 1);
    const row = Math.min(heights - 2, Math.floor(y));
    if (azimuth === undefined) {
      let max = 0;
      for (let x = 0; x < angles; x++) {
        max = Math.max(max, MathUtils.lerp(this.envelope[row * angles + x], this.envelope[(row + 1) * angles + x], y - row));
      }
      return max;
    }
    const a = MathUtils.euclideanModulo(azimuth, tau) / tau * angles;
    const x = Math.floor(a), next = (x + 1) % angles;
    const lower = row * angles, upper = lower + angles;
    return MathUtils.lerp(
      MathUtils.lerp(this.envelope[lower + x], this.envelope[lower + next], a - x),
      MathUtils.lerp(this.envelope[upper + x], this.envelope[upper + next], a - x), y - row,
    );
  }

  clearance(position: Vector3, exclude?: Vector3, exclusionRadius = 0) {
    let nearest = maxClearance;
    const reach = maxClearance + 0.30;
    const low = position.clone().addScalar(-reach).divideScalar(cell).floor();
    const high = position.clone().addScalar(reach).divideScalar(cell).floor();
    for (let x = low.x; x <= high.x; x++) {
      for (let y = low.y; y <= high.y; y++) {
        for (let z = low.z; z <= high.z; z++) {
          const samples = this.grid.get(this.key(x, y, z));
          if (!samples) continue;
          if (this.packed) {
            const [start, count] = samples as readonly [number, number];
            for (let i = start; i < start + count; i += 4) {
              const dx = position.x - this.packed[i], dy = position.y - this.packed[i + 1], dz = position.z - this.packed[i + 2];
              nearest = Math.min(nearest, Math.sqrt(dx * dx + dy * dy + dz * dz) - this.packed[i + 3]);
            }
          } else for (const sample of samples as Sample[]) {
            if (exclude && sample.position.distanceToSquared(exclude) < exclusionRadius ** 2) continue;
            nearest = Math.min(nearest, position.distanceTo(sample.position) - sample.radius);
          }
        }
      }
    }
    return nearest;
  }

  pack(): CrownData {
    const cells = new Float64Array(this.grid.size * 3);
    const count = [...this.grid.values()].reduce((sum, samples) => sum + samples.length, 0);
    const samples = new Float64Array(count * 4);
    let cellIndex = 0, sampleIndex = 0;
    for (const [key, value] of this.grid) {
      cells.set([key, sampleIndex, value.length * 4], cellIndex);
      cellIndex += 3;
      for (const { position, radius } of value as Sample[]) {
        samples.set([position.x, position.y, position.z, radius], sampleIndex);
        sampleIndex += 4;
      }
    }
    return {
      envelope: this.envelope.slice(), maximumRadius: this.maximumRadius,
      bounds: [this.bounds.min.toArray(), this.bounds.max.toArray()], cells, samples,
    };
  }

  private key(x: number, y: number, z: number) {
    // Each offset cell coordinate stays strictly within a 10-bit lane for validated trees and query positions.
    return (x + 512) * 1048576 + (y + 512) * 1024 + z + 512;
  }
}

export class TreeModel {
  readonly attachments: readonly TreeAttachment[];
  readonly signature: string;
  readonly bounds: Box3;
  private readonly crown: CrownSamples;

  constructor(readonly config: Readonly<TreeConfig>, readonly skeleton: TreeSkeleton, previous?: TreeModel, data?: Partial<TreeModelData>) {
    const matching = previous?.skeleton === skeleton && previous.config.needleLength === config.needleLength ? previous : undefined;
    this.crown = matching?.crown ?? new CrownSamples(skeleton, config, data?.crown);
    this.bounds = this.crown.bounds.clone().union(skeleton.bounds);
    this.attachments = matching?.attachments ?? data?.attachments?.map((point) => ({
      ...point, position: new Vector3().copy(point.position), tangent: new Vector3().copy(point.tangent),
      normal: new Vector3().copy(point.normal), proposedCenter: new Vector3().copy(point.proposedCenter),
    })) ?? this.findAttachments();
    this.signature = data?.signature ?? this.summarize();
  }

  pack(): TreeModelData {
    return { skeleton: this.skeleton.pack(), crown: this.crown.pack(), attachments: this.attachments, signature: this.signature };
  }
  get height() { return this.config.height; }
  get maximumCrownRadius() { return this.crown.maximumRadius; }
  get primaryBranches() { return this.skeleton.primary; }
  get topAnchor() { return this.skeleton.trunk.curve.v3.clone(); }
  get basePosition() { return this.skeleton.trunk.curve.v0.clone(); }

  crownRadius(height: number, azimuth?: number) {
    if (!Number.isFinite(height) || (azimuth !== undefined && !Number.isFinite(azimuth))) return 0;
    return this.crown.radius(height / this.height, azimuth);
  }

  crownSurface(height: number, azimuth: number, target = new Vector3()) {
    if (!Number.isFinite(height) || !Number.isFinite(azimuth) || height < 0 || height > this.height) return undefined;
    const radius = this.crownRadius(height, azimuth);
    this.skeleton.trunk.curve.getPoint(height / this.height, target);
    return target.set(target.x + Math.cos(azimuth) * radius, height, target.z + Math.sin(azimuth) * radius);
  }

  branchPosition(branchId: number, t: number, treeToWorld?: Matrix4, target = new Vector3()) {
    const branch = this.skeleton.byId.get(branchId);
    if (!branch || !Number.isFinite(t)) return undefined;
    branch.curve.getPoint(MathUtils.clamp(t, 0, 1), target);
    return treeToWorld ? target.applyMatrix4(treeToWorld) : target;
  }

  branchTip(branchId: number) { return this.branchPosition(branchId, 1); }

  clearance(position: Vector3) {
    if (![position.x, position.y, position.z].every(Number.isFinite)) return undefined;
    if (this.bounds.distanceToPoint(position) > 0.55) return maxClearance;
    return this.crown.clearance(position);
  }

  candidates(type: TreeAttachment['type']) { return this.attachments.filter((point) => point.type === type); }

  branchAttachments(branchId: number, includeDescendants = false) {
    if (!includeDescendants) return this.attachments.filter((point) => point.branchId === branchId);
    return this.attachments.filter((point) => {
      let id: number | null = point.branchId;
      while (id !== null) {
        if (id === branchId) return true;
        id = this.skeleton.byId.get(id)?.parentId ?? null;
      }
      return false;
    });
  }

  private findAttachments() {
    const candidates: TreeAttachment[] = [];
    const frame = branchFrame();
    const center = new Vector3();
    for (const branch of this.skeleton.branches) {
      if (branch.level === 0 || branch.level === 3) continue;
      for (const type of ['light', 'ornament'] as const) {
        const t = type === 'light' ? 0.92 : 0.76;
        const position = branch.curve.getPoint(t);
        if (position.y > this.height * 0.945 || position.y < this.height * 0.16) continue;
        this.skeleton.trunk.curve.getPoint(position.y / this.height, center);
        const x = position.x - center.x, z = position.z - center.z;
        const radius = Math.hypot(x, z);
        const localCrown = this.crownRadius(position.y, Math.atan2(z, x));
        if (radius < localCrown * (type === 'light' ? 0.79 : 0.69)) continue;
        frameAt(branch, t, frame);
        const normal = frame.up.clone().multiplyScalar(type === 'light' ? 1 : -1);
        position.addScaledVector(normal, radiusAt(branch, t));
        const proposedCenter = position.clone().addScaledVector(normal, type === 'light' ? 0.033 : 0.15);
        const clearance = this.crown.clearance(proposedCenter, position, type === 'light' ? 0.035 : 0);
        if (clearance < (type === 'light' ? 0.005 : 0.041)) continue;
        candidates.push({
          id: branch.id + ':' + type, branchId: branch.id, position, normal, tangent: frame.tangent.clone(),
          radius, height: position.y, type, clearance, proposedCenter,
        });
      }
    }
    return candidates;
  }

  private summarize() {
    let hash = 0x811c9dc5;
    const add = (value: number) => { hash = Math.imul(hash ^ value, 0x01000193); };
    for (const character of JSON.stringify(this.config)) add(character.charCodeAt(0));
    for (const branch of this.skeleton.branches) {
      add(branch.id);
      for (const point of [branch.curve.v0, branch.curve.v1, branch.curve.v2, branch.curve.v3]) {
        add(Math.round(point.x * 1e5)); add(Math.round(point.y * 1e5)); add(Math.round(point.z * 1e5));
      }
    }
    for (const point of this.attachments) {
      add(point.branchId);
      add(Number(point.type === 'ornament'));
      add(Math.round(point.clearance * 1e5));
    }
    return 'm2.' + treeAlgorithmVersion + '-' + (hash >>> 0).toString(16).padStart(8, '0');
  }
}
