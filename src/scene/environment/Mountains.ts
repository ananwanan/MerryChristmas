import { BufferGeometry, Color, Float32BufferAttribute, Mesh } from 'three';
import type { MaterialLibrary } from '../../renderer/materials/MaterialLibrary';
import type { ResourceManager } from '../../resources/ResourceManager';
import { SeededRandom } from '../tree/SeededRandom';

export function makeMountains(owner: ResourceManager, library: MaterialLibrary, seed: number, far: number) {
  const position: number[] = [], colors: number[] = [];
  const dark = new Color('#243650'), snow = new Color('#3e5a77'), pale = new Color('#344969');
  for (let layer = 0; layer < 2; layer++) {
    const random = new SeededRandom(seed).fork(11 + layer);
    const count = 256;
    const ridge = Array.from({ length: count }, (_, i) => {
      const heading = i * Math.PI * 2 / count, scale = layer ? 1.28 : 1;
      const radius = far * (layer ? 1.34 : 0.87) + random.range(-1.8, 2.4);
      const shoulders = Math.abs(Math.sin(heading * 2.5 + 1.9) * Math.sin(heading * 4.5 - 1));
      const height = (4 + 13 * shoulders + 3.7 * Math.abs(Math.sin(heading * 8 + 1)) + 2.3 * Math.sin(heading * 17 - 0.8) + random.range(-1.1, 1.3)) * scale;
      return { x: Math.cos(heading) * radius, z: Math.sin(heading) * radius, height,
        snowLine: height * random.range(0.57, 0.83) };
    });
    const push = (point: typeof ridge[number], y: number, color: Color) => {
      position.push(point.x, y, point.z);
      colors.push(color.r, color.g, color.b);
    };
    for (let i = 0; i < count; i++) {
      const a = ridge[i], b = ridge[(i + 1) % count];
      const lower = dark.clone().lerp(pale, layer ? 0.83 : 0.35);
      const upper = lower.clone().lerp(snow, random.range(0.35, 0.48));
      push(a, -6, lower); push(b, -6, lower); push(a, a.snowLine, lower);
      push(b, -6, lower); push(b, b.snowLine, lower); push(a, a.snowLine, lower);
      push(a, a.snowLine, lower); push(b, b.snowLine, lower); push(a, a.height, upper);
      push(b, b.snowLine, lower); push(b, b.height, upper); push(a, a.height, upper);
    }
  }
  const geometry = owner.own(new BufferGeometry());
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  const mesh = new Mesh(geometry, library.basic({ vertexColors: true, fog: false }));
  mesh.name = 'Two alpine ridgelines';
  return mesh;
}
