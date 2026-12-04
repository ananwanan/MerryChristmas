import { Vector3 } from 'three';
import type { CameraPose, CameraProfile } from '../../camera/CameraManager';
import type { ChristmasTree } from './ChristmasTree';

export const treeCameraPresets = {
  front: 'Front', 'three-quarter': 'Three-quarter', back: 'Back', top: 'Crown top',
  trunk: 'Trunk base', branch: 'Primary branch', macro: 'Needle macro', snow: 'Branch snow',
} as const;

export function createTreeCamera(tree: ChristmasTree): CameraProfile {
  const { model, patches } = tree;
  const { bounds, height } = model;
  const size = bounds.getSize(new Vector3());
  const center = bounds.getCenter(new Vector3());
  center.y += height * 0.022;
  const target = new Vector3();
  const tanVertical = Math.tan(35 * Math.PI / 360);

  const overview = (x: number, z: number, y: number): CameraPose => {
    const direction = new Vector3(x, y, z).normalize();
    const right = new Vector3(direction.z, 0, -direction.x).normalize();
    const up = new Vector3().crossVectors(direction, right);
    const corners = [];
    for (const a of [bounds.min.x, bounds.max.x]) for (const b of [bounds.min.y, bounds.max.y]) for (const c of [bounds.min.z, bounds.max.z]) {
      corners.push(target.set(a, b, c).clone().sub(center));
    }
    const projected = corners.map((point) => ({
      x: Math.abs(point.dot(right)), y: Math.abs(point.dot(up)), z: point.dot(direction),
    }));
    return {
      target: center.clone(), direction,
      distance: (aspect) => {
        const fill = aspect < 0.75 ? 0.91 : 1.02;
        return Math.max(...projected.map((point) => point.z +
          Math.max(point.x / Math.max(0.1, aspect), point.y) / (tanVertical * fill)));
      },
    };
  };

  function detail(focus: Vector3, offset: Vector3, distance: number): CameraPose {
    return { target: focus, direction: offset.normalize(), focusScale: 1, distance: (aspect) => distance * Math.max(1, 0.59 / aspect) };
  }
  const outerScore = (point: Vector3) => Math.hypot(point.x, point.z) /
    Math.max(0.1, model.crownRadius(point.y, Math.atan2(point.z, point.x))) + point.z * 0.14 -
    Math.abs(point.y / height - 0.47) * 1.67;
  const outward = (point: Vector3, pitch: number, tangent = 0) => {
    const angle = Math.atan2(point.z, point.x) + tangent;
    return new Vector3(Math.cos(angle), pitch, Math.sin(angle));
  };
  const outer = model.primaryBranches.reduce((best, branch) => outerScore(branch.curve.v3) > outerScore(best.curve.v3) ? branch : best);
  const spray = model.skeleton.branches.reduce((best, branch) => (
    branch.level >= 2 && branch.length > 0.05 && outerScore(branch.curve.v3) > outerScore(best.curve.v3) ? branch : best
  ), outer);
  const snowPatch = patches.reduce<(typeof patches)[number] | undefined>((best, patch) => (
    !best || outerScore(patch.branch.curve.v3) + patch.width * 12 > outerScore(best.branch.curve.v3) + best.width * 12
      ? patch : best
  ), undefined);
  const branchFocus = outer.curve.getPoint(0.74);
  const macro = spray.curve.getPoint(0.79);
  const snow = snowPatch ? snowPatch.branch.curve.getPoint((snowPatch.start + snowPatch.end) / 2) : macro.clone();
  const scale = height / 4.5;
  const top = model.topAnchor;
  const presets: Record<keyof typeof treeCameraPresets, CameraPose> = {
    front: overview(0, 1, 0.055),
    'three-quarter': overview(0.57, 0.82, 0.055),
    back: overview(0, -1, 0.060),
    top: detail(top.add(new Vector3(0, -0.32 * scale, 0)), new Vector3(0.35, 0.53, 1), Math.max(1.85 * scale, size.x * 0.58)),
    trunk: detail(model.basePosition.add(new Vector3(0, 0.30 * scale, 0)), new Vector3(0.29, 0.05, 1), 1.46 * scale),
    branch: detail(branchFocus, outward(branchFocus, 0.29, 0.60), 1.39 * scale),
    macro: detail(macro, outward(macro, 0.48, -0.40), Math.max(0.26 * scale, model.config.needleLength * 6.8)),
    snow: detail(snow, outward(snow, 0.65, -0.28), Math.max(0.37 * scale, model.config.needleLength * 9)),
  };
  return {
    defaultPreset: 'three-quarter', presets, minDistance: 0.12, maxDistance: 75,
    minPolarAngle: 0.12, maxPolarAngle: Math.PI / 2 + 0.035, near: 0.023, far: 160,
  };
}
