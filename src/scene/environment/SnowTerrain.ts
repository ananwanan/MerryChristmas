import { Color, Float32BufferAttribute, MathUtils, Mesh, PlaneGeometry, Vector3 } from 'three';
import { snowMaterial } from '../../renderer/materials/SnowMaterial';
import type { MaterialLibrary } from '../../renderer/materials/MaterialLibrary';
import type { ResourceManager } from '../../resources/ResourceManager';
import type { EnvironmentLayout } from './EnvironmentLayout';

export function makeSnowTerrain(owner: ResourceManager, library: MaterialLibrary, layout: EnvironmentLayout, resolution: number) {
  const { config, terrain, path } = layout;
  const detail = Math.round(resolution * config.terrainDetail / 2) * 2;
  const geometry = owner.own(new PlaneGeometry(2, 2, detail, detail));
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.getAttribute('position'), uv = geometry.getAttribute('uv');
  const normals = geometry.getAttribute('normal');
  const colors = new Float32Array(position.count * 3);
  const packing = new Float32Array(position.count);
  const half = config.terrainSize / 2;
  const expand = (x: number) => x * (Math.min(21, half * 0.45) + (half - Math.min(21, half * 0.45)) * x ** 4);
  const snow = new Color('#859fbc'), packed = new Color('#607b9c'), frost = new Color('#a4bfd5');
  const soil = new Color('#53565f'), mixed = new Color(), normal = new Vector3();
  for (let i = 0; i < position.count; i++) {
    const x = expand(position.getX(i)), z = expand(position.getZ(i));
    const y = terrain.heightAt(x, z);
    terrain.normalAt(x, z, normal);
    position.setXYZ(i, x, y, z);
    normals.setXYZ(i, normal.x, normal.y, normal.z);
    uv.setXY(i, x * 0.76, z * 0.76);
    const distance = path.distanceAt(x, z);
    const ruffle = 0.12 * Math.sin(x * 5.7 + z * 8.1) + 0.07 * Math.sin(z * 14.2);
    const compact = 1 - MathUtils.smoothstep(distance + ruffle, 0.34, 1.0);
    const rim = Math.exp(-((distance + ruffle - 0.96) ** 2) * 22) * 0.37;
    const light = 0.46 + 0.21 * Math.sin(x * 0.61 - z * 0.39) * Math.cos(z * 0.51);
    const contact = 0.27 * Math.exp(-(x * x + z * z) * 0.52) +
      0.19 * Math.exp(-((x - layout.cottage.x) ** 2 + (z - layout.cottage.z) ** 2) * 0.085);
    mixed.copy(snow).lerp(frost, light + rim).lerp(packed, compact * 0.83);
    mixed.lerp(soil, (1 - config.snowCoverage) * (0.54 + light * 0.46)).multiplyScalar(1 - contact - 0.065 * (1 - normal.y));
    mixed.toArray(colors, i * 3);
    packing[i] = compact;
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setAttribute('snowPacking', new Float32BufferAttribute(packing, 1));
  const mesh = new Mesh(geometry, snowMaterial(library, 'terrain'));
  mesh.name = 'Continuous alpine snowfield';
  mesh.receiveShadow = true;
  return mesh;
}
