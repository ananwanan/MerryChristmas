import { BufferGeometry, Float32BufferAttribute, MathUtils, Vector3 } from 'three';
import type { TreeConfig } from './TreeConfig';
import { SeededRandom } from './SeededRandom';
import { branchFrame, frameAt, radiusAt, type TreeBranch, type TreeSkeleton } from './TreeSkeleton';

export interface SnowPatch {
  readonly branch: TreeBranch;
  readonly start: number;
  readonly end: number;
  readonly width: number;
  readonly depth: number;
  readonly offset: number;
}

export function planSnow(skeleton: TreeSkeleton, config: Readonly<TreeConfig>) {
  const patches: SnowPatch[] = [];
  if (config.snowCoverage === 0 || config.snowThickness === 0) return patches;
  const stream = new SeededRandom(config.seed).fork(772);
  const frame = branchFrame();
  const lee = stream.range(0, Math.PI * 2);
  for (const branch of skeleton.branches) {
    if (branch.level < 2 || branch.length < 0.035) continue;
    const rng = stream.fork(branch.id);
    frameAt(branch, 0.55, frame);
    const upward = 1 - Math.abs(frame.tangent.y);
    const exposed = Math.hypot(branch.curve.v3.x, branch.curve.v3.z);
    const wind = 0.71 + 0.29 * Math.cos(branch.azimuth - lee);
    const pocket = 0.60 + 0.40 * Math.sin(branch.curve.v1.x * 4.1 + branch.curve.v1.y * 6.6 + branch.curve.v1.z * 4.2) ** 2;
    const catchment = (branch.level === 2 ? 1.32 : 0.29) * wind * pocket * upward ** 2 *
      MathUtils.smoothstep(exposed, 0.10, 0.44);
    if (rng.float() > config.snowCoverage * catchment) continue;
    const start = rng.range(0.18, 0.58);
    patches.push({
      branch, start, end: Math.min(0.98, start + rng.range(0.25, 0.74)),
      width: rng.range(0.32, 0.83) * config.needleLength * (branch.level === 2 ? 1 : 0.68),
      depth: config.snowThickness * rng.range(0.34, 0.87) * (branch.level === 2 ? 1 : 0.62),
      offset: rng.range(-0.23, 0.23),
    });
  }
  return patches;
}

/** Connected saddle mesh over each carrying shoot, tapered into the needles at both ends. */
export function generateSnow(patches: readonly SnowPatch[], segments: number) {
  const geometry = new BufferGeometry();
  const positions: number[] = [], colors: number[] = [], uv: number[] = [], indices: number[] = [];
  const frame = branchFrame();
  const center = new Vector3(), side = new Vector3();
  const profile = [-1, -0.93, -0.76, -0.44, -0.16, 0.17, 0.44, 0.73, 0.92, 1, 0.70, 0.27, -0.24, -0.70];
  const surface = [0, 0.26, 0.58, 0.83, 0.99, 1, 0.85, 0.64, 0.32, 0, -0.19, -0.32, -0.30, -0.21];
  const stride = profile.length;
  for (const { branch, start, end, width, depth, offset } of patches) {
    const first = positions.length / 3;
    for (let row = 0; row <= segments; row++) {
      const fraction = row / segments;
      const t = MathUtils.lerp(start, end, fraction);
      const lobe = 0.025 + 0.975 * Math.sin(fraction * Math.PI) ** 0.93;
      const undulation = 0.92 + 0.065 * Math.cos(fraction * 12 + branch.id) +
        0.045 * Math.sin(fraction * 25 + branch.id * 0.37);
      branch.curve.getPoint(t, center);
      frameAt(branch, t, frame);
      side.set(-frame.tangent.z, 0, frame.tangent.x).normalize();
      center.addScaledVector(side, offset * width * lobe);
      center.y += radiusAt(branch, t) * 0.24 + width * lobe * 0.13;
      for (let col = 0; col < stride; col++) {
        const margin = 1 + 0.10 * Math.sin(col * 1.77 + fraction * 16 + branch.id) +
          0.085 * Math.cos(fraction * 29 + branch.id * 0.63 + col * 0.43);
        const x = width * profile[col] * lobe * undulation * margin;
        const y = surface[col] * depth * lobe * (0.84 + 0.16 * Math.sin(fraction * 18 + col * 0.49 + branch.id));
        positions.push(center.x + side.x * x, center.y + y, center.z + side.z * x);
        const edge = MathUtils.smoothstep(surface[col], -0.27, 0.52) * MathUtils.smoothstep(lobe, 0.05, 0.48);
        const tint = 0.38 + edge * 0.50 + 0.053 * Math.cos(col * 1.8 + fraction * 12 + branch.id);
        colors.push(tint * 0.88, tint * 0.95, tint);
        uv.push(fraction * branch.length * 12 + branch.id * 0.017, col / stride);
        if (row < segments) {
          const a = first + row * stride + col, b = first + row * stride + (col + 1) % stride;
          indices.push(a, b, a + stride, b, b + stride, a + stride);
        }
      }
    }
    for (let side = 1; side < stride - 1; side++) {
      indices.push(first, first + side + 1, first + side);
      const last = first + segments * stride;
      indices.push(last, last + side, last + side + 1);
    }
  }
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  if (patches.length) {
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  }
  return geometry;
}
