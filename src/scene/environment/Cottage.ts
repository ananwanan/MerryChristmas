import {
  Box3, BoxGeometry, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, Group, Mesh, PointLight,
  TorusGeometry, Vector3, type Material, type MeshStandardMaterial,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { MaterialLibrary } from '../../renderer/materials/MaterialLibrary';
import { surfacePixels, tileNoise } from '../../renderer/materials/ProceduralSurface';
import type { ResourceManager } from '../../resources/ResourceManager';
import { SeededRandom } from '../tree/SeededRandom';
import type { EnvironmentLayout } from './EnvironmentLayout';

export const cottageDimensions = { halfWidth: 2.56, halfDepth: 1.91, eave: 2.60, ridge: 4.26, overhang: 2.37 } as const;

export class Cottage {
  readonly group = new Group();
  readonly smokeOrigin = new Vector3();
  readonly bounds: Box3;
  readonly worldToLocal = new Float32Array(4);
  private readonly window: MeshStandardMaterial;
  private readonly practical: PointLight;

  constructor(owner: ResourceManager, library: MaterialLibrary, layout: EnvironmentLayout, detail: number) {
    const high = detail > 0;
    const random = new SeededRandom(layout.config.seed).fork(127);
    const grain = library.proceduralTexture('cottage-sawn-pine', high ? 128 : 64, high ? 128 : 64, true, () => {
      const size = high ? 128 : 64;
      const fiber = tileNoise(91, 6, 46), knot = tileNoise(94, 5, 7);
      return surfacePixels(size, size, (u, v) => {
        const value = 112 + 31 * fiber(u, v) + 5.5 * Math.sin(v * 126 + knot(u, v) * 12);
        return [value * 1.13, value * 0.74, value * 0.57];
      });
    });
    const logs = library.standard({ map: grain, color: '#be9785', roughness: 0.89, vertexColors: true });
    const beams = library.standard({ map: grain, color: '#87685b', roughness: 0.91, vertexColors: true });
    const trim = library.standard({ color: '#716458', roughness: 0.78, vertexColors: true });
    const roof = library.standard({ color: '#364158', roughness: 0.92, vertexColors: true });
    const stone = library.standard({ color: '#838091', roughness: 0.97, vertexColors: true });
    const mortar = library.standard({ color: '#48444f', roughness: 0.93, vertexColors: true });
    const snow = library.standard({ color: '#adbad0', roughness: 0.88, vertexColors: true });
    const icy = library.standard({ color: '#9daec5', roughness: 0.34, vertexColors: true });
    const green = library.standard({ color: '#254b42', roughness: 0.86, vertexColors: true });
    const red = library.standard({ color: '#9f403f', roughness: 0.61, vertexColors: true });
    this.window = library.standard({ color: '#a75528', emissive: '#ffc178', emissiveIntensity: 1, roughness: 0.26, vertexColors: true });
    const curtain = library.standard({ color: '#63343a', emissive: '#c2713e', emissiveIntensity: 0.07, roughness: 0.95, vertexColors: true });
    const bulbs = library.standard({ color: '#bd7135', emissive: '#ffcc81', emissiveIntensity: 1.75, roughness: 0.38, vertexColors: true });

    const parts = new Map<Material, BufferGeometry[]>();
    function add(material: Material, geometry: BufferGeometry, lightness = 1) {
      let batch = parts.get(material);
      if (!batch) parts.set(material, batch = []);
      const ready = geometry.index ? geometry.toNonIndexed() : geometry;
      if (ready !== geometry) geometry.dispose();
      const count = ready.getAttribute('position').count;
      if (!ready.getAttribute('normal')) ready.computeVertexNormals();
      if (!ready.getAttribute('uv')) ready.setAttribute('uv', new Float32BufferAttribute(new Float32Array(count * 2), 2));
      ready.setAttribute('color', new Float32BufferAttribute(new Float32Array(count * 3).fill(lightness), 3));
      batch.push(ready);
    }
    function box(material: Material, x: number, y: number, z: number, w: number, h: number, d: number, turn = 0, shade = 1) {
      add(material, new BoxGeometry(w, h, d).rotateX(turn).translate(x, y, z), shade);
    }
    function log(x: number, y: number, z: number, length: number, radius = 0.123, side = false) {
      add(logs, new CylinderGeometry(radius * 0.97, radius, length, high ? 14 : 8)
        .rotateZ(Math.PI / 2).rotateY(side ? Math.PI / 2 : 0).translate(x, y, z), random.range(0.69, 1.22));
    }

    box(mortar, 0, 0.16, 0, 5.18, 0.49, 3.92);
    for (const side of [-1, 1]) for (let i = 0; i < 13; i++) {
      box(stone, (i - 6) * 0.392, 0.18 + random.range(-0.06, 0.07), side * 1.97, 0.375, random.range(0.28, 0.39), 0.15, 0, random.range(0.59, 1.12));
    }
    const doorX = 0.12;
    const openings = [[-1.58, 1.42, 0.93, 1.03], [1.51, 1.53, 0.87, 0.96], [doorX, 1.01, 0.90, 1.73]];
    for (let row = 0; row < 10; row++) {
      const y = 0.39 + row * 0.224;
      const edge = 2.59 + 0.06 * (row % 2);
      log(0, y, -1.92, edge * 2);
      for (const side of [-1, 1]) log(side * 2.53, y, 0, 3.91 + 0.17 * (row % 2), 0.124, true);
      let left = -edge;
      const active = openings.filter(([, center, , height]) => Math.abs(y - center) < height / 2 + 0.055)
        .sort((a, b) => a[0] - b[0]);
      for (const [center, , width] of active) {
        const end = center - width / 2;
        log((left + end) / 2, y, 1.91, end - left);
        left = center + width / 2;
      }
      log((left + edge) / 2, y, 1.91, edge - left);
    }
    for (const side of [-1, 1]) for (let row = 0; row < 9; row++) {
      const y = 2.55 + row * 0.187;
      const length = 3.86 * (4.29 - y) / 1.74;
      log(side * 2.52, y, 0, length, 0.107, true);
    }

    const { eave, ridge, overhang } = cottageDimensions;
    const pitch = Math.atan((ridge - eave) / overhang);
    const slope = Math.hypot(ridge - eave, overhang);
    for (const side of [-1, 1]) {
      box(roof, 0, (ridge + eave) / 2, side * overhang / 2, 5.88, 0.16, slope + 0.12, pitch * side);
      box(beams, 0, eave - 0.144, side * (overhang - 0.092), 5.91, 0.21, 0.14);
      for (const gable of [-1, 1]) {
        box(beams, gable * 2.92, (ridge + eave) / 2 - 0.06, side * overhang / 2, 0.13, 0.21, slope + 0.22, pitch * side);
      }
      const columns = high ? 30 : 15;
      const strips = high ? 8 : 5;
      const geometry = new BufferGeometry();
      const vertices: number[] = [], ids: number[] = [];
      for (let i = 0; i <= columns; i++) {
        const x = (i / columns - 0.5) * 5.96;
        const scallop = 0.055 * Math.cos(i * 0.86) + 0.047 * Math.sin(i * 2.4);
        for (let j = 0; j <= strips; j++) {
          const u = j / strips;
          const over = 0.15 + scallop * 0.55 + 0.017 * Math.sin(i * 1.51);
          const sag = u ** 11 * (0.105 + scallop * 0.7);
          const y = ridge + 0.213 - (ridge - eave) * u + 0.061 * Math.sin(u * Math.PI) * Math.sin(i * 0.74 + u * 4) - sag * 0.53;
          vertices.push(x, y, side * u * (overhang + over));
        }
        vertices.push(x, eave - 0.105 - Math.max(0, scallop), side * (overhang + 0.21 + scallop * 0.62));
      }
      for (let i = 0; i < columns; i++) for (let j = 0; j <= strips; j++) {
        const a = i * (strips + 2) + j, b = a + strips + 2;
        ids.push(...(side === 1 ? [a, a + 1, b, b, a + 1, b + 1] : [a, b, a + 1, b, b + 1, a + 1]));
      }
      geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
      geometry.setIndex(ids);
      geometry.computeVertexNormals();
      add(snow, geometry);
      if (high) for (let i = 0; i < 14; i++) {
        const x = random.range(-2.82, 2.82), length = random.range(0.07, 0.24);
        add(icy, new CylinderGeometry(0.014, 0.001, length, 5).translate(x, eave - 0.055 - length / 2, side * 2.4));
      }
    }

    function window(x: number, y: number, w: number, h: number) {
      box(mortar, x, y, 1.86, w + 0.04, h + 0.05, 0.15);
      for (let i = 0; i < 4; i++) box(thisWindow(), x + (i - 1.5) * w / 4, y, 1.96, w / 4 + 0.005, h, 0.03, 0, [0.58, 1.0, 0.83, 0.55][i]);
      for (const side of [-1, 1]) {
        const xside = x + side * w / 2;
        box(trim, xside, y, 2.061, 0.091, h + 0.16, 0.14);
        box(trim, x, y + side * h / 2, 2.071, w + 0.18, 0.088, 0.16);
        box(beams, xside + side * 0.14, y, 2.034, 0.19, h, 0.052);
        for (let i = 0; i < (high ? 5 : 3); i++) {
          const width = w * (0.16 - i * 0.014);
          const offset = 0.027 + width / 2 + Math.sin(i * 1.7) * 0.018;
          box(curtain, xside - side * offset, y + h * (0.36 - i * 0.15), 1.994 + i * 0.002,
            width, h * 0.173, 0.019, 0, 0.55 + 0.08 * i);
        }
      }
      box(beams, x, y, 2.056, 0.041, h, 0.08);
      box(beams, x, y + h * 0.07, 2.056, w, 0.042, 0.083);
      box(snow, x + 0.016, y - h / 2 - 0.02, 2.15, w + 0.19, 0.048, 0.18);
    }
    const thisWindow = () => this.window;
    for (const [x, y, w, h] of openings.slice(0, 2)) window(x, y, w, h);
    box(beams, doorX, 1.035, 1.981, 0.91, 1.79, 0.145);
    for (let i = 0; i < 5; i++) box(logs, doorX + (i - 2) * 0.166, 1.04, 2.066, 0.158, 1.72, 0.029, 0, 0.91 + 0.12 * (i % 2));
    for (const side of [-1, 1]) box(trim, doorX + side * 0.49, 1.04, 2.09, 0.13, 1.91, 0.156);
    box(trim, doorX, 2.012, 2.09, 1.11, 0.15, 0.18);
    box(bulbs, doorX + 0.28, 1.02, 2.14, 0.046, 0.067, 0.055);
    for (let i = 0; i < 3; i++) {
      const h = 0.12 + i * 0.105;
      box(stone, doorX, h / 2 - 0.02, 2.67 - i * 0.22, 1.52 - i * 0.12, h, 0.47);
      box(snow, doorX, h - 0.017, 2.72 - i * 0.21, 1.41 - i * 0.13, 0.04, 0.37);
    }
    add(green, new TorusGeometry(0.233, 0.064, 7, 22).translate(doorX, 1.54, 2.121));
    for (let i = 0; i < 9; i++) {
      const t = i * Math.PI * 2 / 9;
      box(red, doorX + Math.cos(t) * 0.24, 1.54 + Math.sin(t) * 0.24, 2.178, 0.048, 0.044, 0.045);
    }
    box(red, doorX, 1.318, 2.176, 0.22, 0.079, 0.045);
    for (let i = 0; i < 21; i++) {
      const x = (i - 10) * 0.262;
      const y = 2.437 - 0.13 * Math.sin(i * Math.PI / 5) ** 2;
      box(beams, x, y + 0.064, 2.34, 0.038, 0.084, 0.044);
      box(bulbs, x, y, 2.36, 0.041, 0.062, 0.047, 0, random.range(0.70, 1.08));
    }

    const chimneyX = 1.37, chimneyZ = -0.58, top = 4.99;
    box(mortar, chimneyX, 4.20, chimneyZ, 0.64, 1.47, 0.61);
    for (let row = 0; row < 7; row++) {
      const y = 3.72 + row * 0.174;
      for (const side of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
          const shade = random.range(0.58, 1.07);
          const x = (i - 1) * 0.215;
          box(stone, chimneyX + x, y, chimneyZ + side * 0.304, 0.206, 0.153, 0.069, 0, shade);
          box(stone, chimneyX + side * 0.322, y, chimneyZ + x, 0.067, 0.155, 0.198, 0, shade * 0.94);
        }
        if (row !== 0) continue;
        box(snow, chimneyX + side * 0.37, 4.045, chimneyZ, 0.19, 0.15, 0.53, -pitch);
        box(snow, chimneyX, top - 0.024, chimneyZ + side * 0.30, 0.83, 0.116, 0.20);
        box(snow, chimneyX + side * 0.34, top - 0.023, chimneyZ, 0.19, 0.116, 0.49);
      }
    }
    box(mortar, chimneyX, top - 0.068, chimneyZ, 0.48, 0.021, 0.38);

    for (const [material, pieces] of parts) {
      const geometry = owner.own(mergeGeometries(pieces));
      for (const piece of pieces) piece.dispose();
      const mesh = new Mesh(geometry, material);
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
    this.group.name = 'Pine and fieldstone cottage';
    const height = layout.terrain.cottageFloor - 0.07;
    this.group.position.set(layout.cottage.x, height, layout.cottage.z);
    this.group.rotation.y = layout.config.cottageRotation;
    this.group.updateMatrixWorld(true);
    this.smokeOrigin.copy(this.group.localToWorld(new Vector3(chimneyX, top + 0.066, chimneyZ)));
    this.bounds = new Box3().setFromObject(this.group);
    const a = this.group.rotation.y;
    this.worldToLocal.set([layout.cottage.x, layout.cottage.z, Math.cos(a), Math.sin(a)]);
    this.practical = new PointLight('#ffae64', 38, 8);
    this.practical.position.set(0.38, 1.37, 2.92);
    this.practical.name = 'Window spill';
    this.group.add(this.practical);
  }

  configure(visible: boolean, lighting: boolean, intensity: number) {
    this.group.visible = visible;
    this.window.emissiveIntensity = lighting ? 0.83 * intensity : 0;
    this.practical.intensity = lighting ? 32 * intensity : 0;
  }
}
