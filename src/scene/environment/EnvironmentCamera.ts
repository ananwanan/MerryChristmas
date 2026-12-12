import { Vector3 } from 'three';
import type { CameraPose, CameraProfile } from '../../camera/CameraManager';
import { cottageDimensions } from './Cottage';
import type { EnvironmentLayout } from './EnvironmentLayout';

export const environmentCameraPresets = {
  winter: 'Winter Overview', clearing: 'Christmas Clearing', cottage: 'Cottage Front', window: 'Cottage Window',
  path: 'Snow Path', forest: 'Forest Edge', aurora: 'Aurora Sky', moon: 'Moonlit Forest',
  cinematic: 'Low Cinematic Angle', wide: 'Wide Establishing Shot', roof: 'Cottage Roof', chimney: 'Chimney Smoke',
  terrain: 'Terrain Detail', sky: 'Star Field',
} as const;

export function environmentCamera(layout: EnvironmentLayout, tree: CameraProfile, cottageEnabled: boolean): CameraProfile {
  const pose = (target: Vector3, eye: Vector3, portrait = 0.60, focusScale = 0.39): CameraPose => {
    const distance = eye.distanceTo(target);
    return { target, direction: eye.sub(target).normalize(), focusScale,
      distance: aspect => distance * Math.max(1, portrait / aspect) };
  };
  const point = (x: number, y: number, z: number) => new Vector3(x, y, z);
  const world = (x: number, y: number, z: number) => {
    const p = layout.cottageToWorld(x, z);
    return point(p.x, layout.terrain.cottageFloor + y, p.z);
  };
  return {
    ...tree, defaultPreset: 'winter', minDistance: 0.12, maxDistance: 94, near: 0.055, far: 242, maxPolarAngle: 1.94,
    presets: {
      ...tree.presets,
      winter: pose(point(0.99, 2.78, -2.05), point(-4.45, 1.96, 9.95), 0.67),
      clearing: pose(point(0.19, 2.12, -0.37), point(-1.45, 2.65, 8.52)),
      cottage: pose(world(0, 2.38, 0), world(-3.46, 2.88, 8.65), 0.77),
      window: pose(world(-1.57, 1.42, 1.96), world(-2.49, 1.54, 3.98), 0.68, 1),
      path: pose(point(2.5, 0.83, -1.7), point(-1.66, 1.25, 6.6)),
      forest: pose(point(-7.8, 2.31, -7.4), point(-3.2, 1.69, 3.35)),
      aurora: pose(point(0.9, 5.2, -9), point(0.14, 2.03, 9.6), 0.45),
      moon: pose(point(-6.6, 4.9, -17), point(0.8, 2.2, 4.9), 0.48),
      cinematic: pose(point(0.62, 2.08, -1.2), point(-1.0, 0.64, 9.2), 0.57),
      wide: pose(point(1.6, 2.7, -4.2), point(-2.9, 4.9, 16.5), 0.7),
      roof: pose(world(0, cottageDimensions.ridge - 0.31, 0.57), world(-5.3, 6.7, 5.4)),
      chimney: pose(world(1.9, 5.32, -0.55), world(-2.7, 6.12, 7.6)),
      terrain: pose(point(0.1, 0.22, 4.7), point(-0.7, 0.89, 7.1), 0.5, 0.75),
      sky: pose(point(-2.1, 9.6, -16.5), point(0, 1.87, 1.6), 0.43),
    },
    avoidObstacles(position) {
      const clearance = Math.max(0, 1.72 - position.y * .31);
      const radius = Math.hypot(position.x, position.z);
      if (radius < clearance) {
        const angle = Math.atan2(position.x, position.z);
        position.x = Math.sin(angle) * clearance;
        position.z = Math.cos(angle) * clearance;
      }
    },
    constrain(position) {
      const { x, z } = position;
      const floor = layout.terrain.heightAt(x, z) + 0.33;
      if (position.y < floor) position.y = floor;
      const local = layout.cottageToLocal(x, z);
      const cx = local.x, cz = local.z;
      const limitX = 3.08, limitZ = 2.54;
      if (cottageEnabled && Math.abs(cx) < limitX && Math.abs(cz) < limitZ &&
        position.y < layout.terrain.cottageFloor + cottageDimensions.ridge + 0.30) {
        const px = limitX - Math.abs(cx) < limitZ - Math.abs(cz) ? Math.sign(cx || 1) * limitX : cx;
        const pz = px === cx ? Math.sign(cz || 1) * limitZ : cz;
        const safe = layout.cottageToWorld(px, pz);
        position.x = safe.x;
        position.z = safe.z;
        position.y = Math.max(position.y, layout.terrain.heightAt(safe.x, safe.z) + 0.33);
      }
    },
  };
}
