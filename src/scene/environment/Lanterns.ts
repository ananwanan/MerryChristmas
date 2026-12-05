import { BoxGeometry, CylinderGeometry, Group, InstancedMesh, Object3D, PointLight, type BufferGeometry, type Material } from 'three';
import type { MaterialLibrary } from '../../renderer/materials/MaterialLibrary';
import type { ResourceManager } from '../../resources/ResourceManager';
import type { EnvironmentLayout } from './EnvironmentLayout';

export function makeLanterns(owner: ResourceManager, library: MaterialLibrary, layout: EnvironmentLayout) {
  const group = new Group();
  group.name = 'Path lanterns';
  const steel = library.standard({ color: '#403942', roughness: 0.72 });
  const glass = library.standard({ color: '#df8d43', emissive: '#ffb350', emissiveIntensity: 2.3, roughness: 0.35 });
  const snow = library.standard({ color: '#b5c8e0', roughness: 0.85 });
  const actor = new Object3D();
  const pieces: { geometry: BufferGeometry; material: Material; y: number; x?: number; z?: number }[] = [
    { geometry: new CylinderGeometry(0.046, 0.068, 0.51, 7), material: steel, y: 0.255 },
    { geometry: new BoxGeometry(0.28, 0.074, 0.28), material: steel, y: 0.51 },
    { geometry: new BoxGeometry(0.17, 0.212, 0.17), material: glass, y: 0.645 },
    { geometry: new CylinderGeometry(0.079, 0.20, 0.088, 4, 1).rotateY(Math.PI / 4), material: steel, y: 0.80 },
    { geometry: new CylinderGeometry(0.069, 0.173, 0.052, 4, 1).rotateY(Math.PI / 4), material: snow, y: 0.842 },
  ];
  for (const x of [-0.10, 0.10]) for (const z of [-0.10, 0.10]) {
    pieces.push({ geometry: new BoxGeometry(0.026, 0.255, 0.026), material: steel, y: 0.653, x, z });
  }
  for (const { geometry, material, y, x = 0, z = 0 } of pieces) {
    owner.own(geometry);
    const batch = owner.own(new InstancedMesh(geometry, material, layout.lanterns.length));
    for (let i = 0; i < layout.lanterns.length; i++) {
      const point = layout.lanterns[i];
      actor.position.set(point.x + x, y + layout.terrain.heightAt(point.x, point.z), point.z + z);
      actor.updateMatrix();
      batch.setMatrixAt(i, actor.matrix);
    }
    batch.computeBoundingSphere();
    group.add(batch);
  }
  // Two spaced practicals cast local bounce without creating additional shadow maps.
  const practicals = [1, 3].map(index => {
    const point = layout.lanterns[index];
    const light = new PointLight('#ffa351', 3.6, 3.3);
    light.name = 'Lantern spill';
    light.position.set(point.x, layout.terrain.heightAt(point.x, point.z) + 0.54, point.z);
    group.add(light);
    return light;
  });
  return { group, sample(intensity: number) {
    glass.emissiveIntensity = 2.3 * intensity;
    for (const practical of practicals) practical.intensity = 3.6 * intensity;
  } };
}
