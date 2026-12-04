import { BufferGeometry, Float32BufferAttribute, MathUtils, Vector3 } from 'three';
import type { TreeQuality } from '../../settings/QualityPreset';
import { branchFrame, frameAt, radiusAt, type TreeSkeleton } from './TreeSkeleton';
import type { TreeConfig } from './TreeConfig';

export function generateWood(skeleton: TreeSkeleton, config: Readonly<TreeConfig>, quality: TreeQuality) {
  const positions: number[] = [], colors: number[] = [], uv: number[] = [], indices: number[] = [];
  const seams: number[] = [];
  const center = new Vector3(), normal = new Vector3();
  const frame = branchFrame();
  for (const branch of skeleton.branches) {
    const level = branch.level;
    const radial = [quality.radialSegments * 2, quality.radialSegments, Math.max(4, quality.radialSegments - 2), 4][level];
    const steps = [quality.curveSegments * 6, quality.curveSegments, Math.max(3, quality.curveSegments - 3), quality.twigSegments][level];
    const stride = radial + 1;
    const start = positions.length / 3;
    for (let segment = 0; segment <= steps; segment++) {
      const t = segment / steps;
      branch.curve.getPoint(t, center);
      frameAt(branch, t, frame);
      let radius = radiusAt(branch, t, config.trunkTaper);
      // A short flare models the branch collar inside its parent's surface.
      if (level > 0) radius *= 1 + 0.30 * (1 - t) ** 7;
      const twist = t * (level === 0 ? 0.60 : 0.15) + branch.id * 0.019;
      const shade = MathUtils.lerp(level > 1 ? 0.59 : 0.72, level > 1 ? 1.06 : 0.88, t);
      seams.push(start + segment * stride, start + segment * stride + radial);
      for (let side = 0; side <= radial; side++) {
        const angle = (side % radial) / radial * Math.PI * 2 + twist;
        const asymmetry = 1 + 0.085 * Math.sin(angle * 3 + t * 5) + 0.043 * Math.cos(angle * 5 - t * 9 + branch.id);
        normal.copy(frame.side).multiplyScalar(Math.cos(angle)).addScaledVector(frame.up, Math.sin(angle));
        normal.multiplyScalar(radius * asymmetry).add(center);
        positions.push(normal.x, normal.y, normal.z);
        colors.push(shade, shade * (level > 1 ? 1.07 : 1), shade * 0.95);
        uv.push(side / radial, t * branch.length * (level === 0 ? 0.61 : 1.7));
        if (segment < steps && side < radial) {
          const a = start + segment * stride + side;
          const b = a + stride;
          indices.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    }
    // Close the exposed ends using separate vertices so cap normals do not flatten the bark.
    for (const end of [0, steps]) {
      const ring = start + end * stride;
      const cap = positions.length / 3;
      branch.curve.getPoint(end / steps, center);
      positions.push(center.x, center.y, center.z);
      colors.push(0.7, 0.68, 0.62);
      uv.push(0.5, 0.5);
      for (let side = 0; side < radial; side++) {
        positions.push(...positions.slice((ring + side) * 3, (ring + side) * 3 + 3));
        colors.push(0.7, 0.68, 0.62);
        uv.push(0.5 + Math.cos(side / radial * Math.PI * 2) * 0.5, 0.5 + Math.sin(side / radial * Math.PI * 2) * 0.5);
        const a = cap + 1 + side, b = cap + 1 + (side + 1) % radial;
        if (end === 0) indices.push(cap, a, b);
        else indices.push(cap, b, a);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const normals = geometry.getAttribute('normal');
  for (let index = 0; index < seams.length; index += 2) {
    const a = seams[index], b = seams[index + 1];
    normal.set(normals.getX(a) + normals.getX(b), normals.getY(a) + normals.getY(b), normals.getZ(a) + normals.getZ(b)).normalize();
    normals.setXYZ(a, normal.x, normal.y, normal.z);
    normals.setXYZ(b, normal.x, normal.y, normal.z);
  }
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}
