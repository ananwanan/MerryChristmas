import {
  Box3Helper, BufferGeometry, Color, Float32BufferAttribute, Group, LineBasicMaterial, LineSegments,
  Points, PointsMaterial, Vector3,
} from 'three';
import type { ResourceManager } from '../../resources/ResourceManager';
import type { FoliageBatch } from './ChristmasTree';
import type { TreeModel } from './TreeModel';

export type TreeOverlay = 'none' | 'skeleton' | 'bounds' | 'crown' | 'attachments' | 'lod';

export interface TreeDebugOptions {
  overlay: TreeOverlay;
  wood: boolean;
  needles: boolean;
  snow: boolean;
}

export const defaultTreeDebug: Readonly<TreeDebugOptions> = Object.freeze({
  overlay: 'none', wood: true, needles: true, snow: true,
});

export function createTreeOverlay(owner: ResourceManager, model: TreeModel, overlay: TreeOverlay, batches: readonly FoliageBatch[]) {
  const group = new Group();
  if (overlay === 'none') return group;
  if (overlay === 'lod' || overlay === 'bounds') {
    const boxes = overlay === 'lod' ? batches.map((batch) => batch.bounds) : model.primaryBranches.map((branch) => branch.bounds);
    for (const box of boxes) {
      const helper = owner.own(new Box3Helper(box, 0xf1b969));
      (helper.material as LineBasicMaterial).depthTest = false;
      helper.renderOrder = 8;
      group.add(helper);
    }
    return group;
  }
  const positions: number[] = [], colors: number[] = [];
  const push = (position: Vector3, color: Color) => {
    positions.push(position.x, position.y, position.z);
    colors.push(color.r, color.g, color.b);
  };
  const palette = ['#e7aa73', '#ffcc7f', '#76d4ac', '#538c90'].map((color) => new Color(color));
  if (overlay === 'attachments') {
    const light = new Color('#a3e8dc'), ornament = new Color('#ffae69');
    for (const point of model.attachments) push(point.position, point.type === 'light' ? light : ornament);
  }
  if (overlay === 'skeleton') {
    for (const branch of model.skeleton.branches) {
      const steps = [32, 13, 5, 2][branch.level];
      for (let i = 0; i < steps; i++) {
        push(branch.curve.getPoint(i / steps), palette[branch.level]);
        push(branch.curve.getPoint((i + 1) / steps), palette[branch.level]);
      }
    }
  }
  if (overlay === 'crown') {
    const slices = 24, sides = 48;
    for (let slice = 1; slice <= slices; slice++) for (let side = 0; side < sides; side++) {
      const h = slice / slices * model.height;
      const angle = side / sides * Math.PI * 2;
      const position = model.crownSurface(h, angle)!;
      push(position, palette[2]);
      push(model.crownSurface(h, (side + 1) / sides * Math.PI * 2)!, palette[2]);
      if (slice > 1 && side % 4 === 0) {
        push(position, palette[3]);
        push(model.crownSurface(h - model.height / slices, angle)!, palette[3]);
      }
    }
  }
  const geometry = owner.own(new BufferGeometry());
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  const object = overlay === 'attachments'
    ? new Points(geometry, owner.own(new PointsMaterial({ size: 0.044, vertexColors: true, depthTest: false })))
    : new LineSegments(geometry, owner.own(new LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, opacity: 0.82 })));
  object.renderOrder = 8;
  group.add(object);
  return group;
}
