import { Box3, CubicBezierCurve3, Vector3 } from 'three';

export type BranchLevel = 0 | 1 | 2 | 3;

export interface TreeBranch {
  readonly id: number;
  readonly parentId: number | null;
  readonly primaryId: number;
  readonly level: BranchLevel;
  readonly whorl: number;
  readonly parentT: number;
  readonly curve: CubicBezierCurve3;
  readonly radius: number;
  readonly tipRadius: number;
  readonly length: number;
  readonly azimuth: number;
  readonly elevation: number;
  readonly curvature: number;
  readonly bounds: Box3;
}

export interface BranchFrame {
  readonly tangent: Vector3;
  readonly side: Vector3;
  readonly up: Vector3;
}

export function branchFrame(): BranchFrame {
  return { tangent: new Vector3(), side: new Vector3(), up: new Vector3() };
}

export function frameAt(branch: TreeBranch, t: number, frame: BranchFrame) {
  // Differentiate the cubic directly, avoiding Curve.getTangent's temporary vectors.
  const { v0, v1, v2, v3 } = branch.curve;
  const s = 1 - t, a = s * s, b = 2 * s * t, c = t * t;
  frame.tangent.set(
    a * (v1.x - v0.x) + b * (v2.x - v1.x) + c * (v3.x - v2.x),
    a * (v1.y - v0.y) + b * (v2.y - v1.y) + c * (v3.y - v2.y),
    a * (v1.z - v0.z) + b * (v2.z - v1.z) + c * (v3.z - v2.z),
  ).normalize();
  if (branch.level === 0) {
    frame.side.set(1, 0, 0).addScaledVector(frame.tangent, -frame.tangent.x).normalize();
  } else {
    frame.side.set(-Math.sin(branch.azimuth), 0, Math.cos(branch.azimuth));
    frame.side.addScaledVector(frame.tangent, -frame.side.dot(frame.tangent)).normalize();
  }
  frame.up.crossVectors(frame.side, frame.tangent).normalize();
  return frame;
}

export function radiusAt(branch: TreeBranch, t: number, trunkTaper = 1.4) {
  const exponent = branch.level === 0 ? trunkTaper : 1.16;
  const flare = branch.level === 0 ? 1 + 0.21 * Math.pow(1 - t, 36) : 1;
  return (branch.tipRadius + (branch.radius - branch.tipRadius) * Math.pow(1 - t, exponent)) * flare;
}

export class TreeSkeleton {
  readonly bounds = new Box3();
  readonly byId = new Map<number, TreeBranch>();
  readonly primary: TreeBranch[] = [];
  readonly counts = [0, 0, 0, 0];

  constructor(readonly branches: readonly TreeBranch[]) {
    for (const branch of branches) {
      this.counts[branch.level]++;
      this.byId.set(branch.id, branch);
      this.bounds.union(branch.bounds);
      if (branch.level === 1) this.primary.push(branch);
    }
  }

  get trunk() { return this.branches[0]; }

  pack() {
    const stride = 24;
    const data = new Float64Array(this.branches.length * stride);
    for (const [index, branch] of this.branches.entries()) {
      const { curve } = branch;
      const offset = index * stride;
      data.set([
        branch.id, branch.parentId ?? -1, branch.primaryId, branch.level, branch.whorl, branch.parentT,
        branch.radius, branch.tipRadius, branch.length, branch.azimuth, branch.elevation, branch.curvature,
      ], offset);
      curve.v0.toArray(data, offset + 12);
      curve.v1.toArray(data, offset + 15);
      curve.v2.toArray(data, offset + 18);
      curve.v3.toArray(data, offset + 21);
    }
    return data;
  }

  static unpack(data: Float64Array) {
    const branches: TreeBranch[] = [];
    for (let i = 0; i < data.length; i += 24) {
      const curve = new CubicBezierCurve3(
        new Vector3().fromArray(data, i + 12), new Vector3().fromArray(data, i + 15),
        new Vector3().fromArray(data, i + 18), new Vector3().fromArray(data, i + 21),
      );
      const radius = data[i + 6];
      const bounds = new Box3().setFromPoints([curve.v0, curve.v1, curve.v2, curve.v3]).expandByScalar(radius * 1.42);
      branches.push({
        id: data[i], parentId: data[i + 1] < 0 ? null : data[i + 1], primaryId: data[i + 2],
        level: data[i + 3] as BranchLevel, whorl: data[i + 4], parentT: data[i + 5], radius,
        tipRadius: data[i + 7], length: data[i + 8], azimuth: data[i + 9], elevation: data[i + 10],
        curvature: data[i + 11], curve, bounds,
      });
    }
    return new TreeSkeleton(branches);
  }
}
