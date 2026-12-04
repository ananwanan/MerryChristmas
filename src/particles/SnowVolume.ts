import { Box3, Vector3 } from 'three';

export type SnowLayer = 'far' | 'mid' | 'near';

export interface SnowVolume {
  readonly bounds: Box3;
  readonly floor: number;
}

export function treeSnowVolumes(center: Vector3, height: number, radius: number): Record<SnowLayer, SnowVolume> {
  function volume(width: number, top: number): SnowVolume {
    const floor = center.y - 0.025;
    return {
      bounds: new Box3(
        new Vector3(center.x - width, floor, center.z - width),
        new Vector3(center.x + width, center.y + top, center.z + width),
      ),
      floor,
    };
  }
  return {
    far: volume(Math.max(25, radius * 9), Math.max(12, height * 2.7)),
    mid: volume(Math.max(10, radius * 4.5), height * 1.65),
    near: volume(Math.max(11, radius * 5), height * 1.5),
  };
}
