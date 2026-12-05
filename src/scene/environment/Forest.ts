import {
  Box3, Box3Helper, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, Frustum, Group, InstancedMesh, MathUtils, Matrix4,
  Object3D, Vector3, type PerspectiveCamera,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { MaterialLibrary } from '../../renderer/materials/MaterialLibrary';
import type { ResourceManager } from '../../resources/ResourceManager';
import { SeededRandom } from '../tree/SeededRandom';
import type { EnvironmentLayout, ForestTree } from './EnvironmentLayout';

function prototype(species: number, level: number, coverage: number) {
  const random = new SeededRandom(31608).fork(species);
  const position: number[] = [], tint: number[] = [], normals: number[] = [];
  const ice = new Color('#9db8d0'), shadow = new Color('#203c46'), pine = new Color('#466563');
  const wood = new Color('#4a3337'), color = new Color();
  const triangle = (a: Vector3, b: Vector3, c: Vector3, surface: Color) => {
    const normal = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a)).normalize();
    for (const v of [a, b, c]) {
      normals.push(normal.x, normal.y, normal.z);
      position.push(v.x, v.y, v.z);
      tint.push(surface.r, surface.g, surface.b);
    }
  };
  const rotations = level === 0 ? 10 : level === 1 ? 8 : 7;
  const tiers = level === 0 ? 10 : level === 1 ? 8 : 5;
  const radius = [0.36, 0.30, 0.32][species];
  for (let tier = 0; tier < tiers; tier++) {
    const h = 0.17 + 0.77 * tier / tiers;
    const width = radius * ((1 - h) ** [0.79, 0.88, 1.05][species]) * random.range(0.87, 1.14);
    const turn = random.range(0, 6.28);
    const lean = (species === 2 ? 0.079 : 0.032) * h ** 2;
    const top = new Vector3(lean, Math.min(0.996, h + width * 0.57 + 0.12), 0);
    const inner = new Vector3(lean, h - 0.055, 0);
    const point = (i: number, r: number, y: number, angle = 0) => {
      const t = turn + (i + angle) * Math.PI * 2 / rotations;
      return new Vector3(lean + Math.cos(t) * r, y, Math.sin(t) * r);
    };
    const tips = Array.from({ length: rotations }, (_, i) => point(i, width * random.range(0.83, 1.20), h + random.range(-0.048, 0.012)));
    const gaps = Array.from({ length: rotations }, (_, i) => point(i, width * random.range(0.62, 0.82), h + 0.038, 0.5));
    for (let i = 0; i < rotations; i++) {
      const tip = tips[i], next = tips[(i + 1) % rotations], gap = gaps[i];
      color.copy(shadow).lerp(pine, random.range(0.0, 0.64));
      triangle(top, gap, tip, color);
      triangle(top, next, gap, color);
      triangle(inner, tip, gap, shadow);
      triangle(inner, gap, next, shadow);
      if (tier > 0 || level !== 0 || i % 2 === 0) {
        const patch = random.range(0.52, 0.99) * coverage * (0.81 + 0.16 * Math.cos(i * 6.28 / rotations + turn));
        const crown = top.clone().add(new Vector3(0, 0.009, 0));
        const a = crown.clone().lerp(tip, patch).add(new Vector3(0, 0.008, 0));
        const b = crown.clone().lerp(gap, patch * 0.85).add(new Vector3(0, 0.007, 0));
        const c = crown.clone().lerp(next, patch * 0.89).add(new Vector3(0, 0.008, 0));
        color.copy(ice).multiplyScalar(random.range(0.67, 1.13));
        if (patch > 0.07 && level === 2) {
          triangle(crown, b, a, color);
          triangle(crown, c, b, color);
        }
      }
      if (level < 2) {
        const angle = turn + i * Math.PI * 2 / rotations;
        const windward = coverage * (0.80 + 0.20 * Math.cos(angle - 0.48));
        const reach = width * (level === 0 ? 1.18 : 1.08) * random.range(0.90, 1.18);
        spray(angle, reach, h, lean, windward);
        if (level === 0 && tier < 8) spray(angle + 0.23, reach * 0.74, h - 0.022, lean, windward * 0.71);
      }
    }
  }
  // Each spray fans out, droops mid-branch and turns up at the tip. Rounded upper rims
  // carry the snow, with a thinner windward layer and evergreen undersides.
  function spray(angle: number, reach: number, h: number, lean: number, coverage: number) {
    const ux = Math.cos(angle), uz = Math.sin(angle);
    const sections = level === 0 ? 5 : 3;
    const slices = level === 0 ? 9 : 6;
    const vertices: { x: number; y: number; z: number; nx: number; ny: number; nz: number; color: Color }[][] = [];
    for (let ring = 0; ring <= sections; ring++) {
      const t = ring / sections;
      const shape = 0.038 + 0.962 * Math.sin(Math.PI * t ** 0.76) ** 0.77;
      const radius = reach * (0.12 + 0.88 * t);
      const droop = reach * (0.52 * (1 - t) ** 2 - 0.10 * Math.sin(t * Math.PI * 1.33));
      const row = [];
      for (let j = 0; j < slices; j++) {
        const a = j * Math.PI * 2 / slices;
        const up = Math.cos(a), side = Math.sin(a);
        const tuft = 1 + 0.11 * Math.sin(angle * 7 + ring * 2.9 + j * 0.81);
        const width = reach * shape * side * 0.37 * tuft;
        const powder = MathUtils.smoothstep(up, 0.12, 0.82) * MathUtils.smoothstep(t, 0.10, 0.45) * coverage;
        const height = reach * shape * up * (0.22 + 0.13 * powder);
        const bend = reach * t * t * 0.14;
        const color = shadow.clone().lerp(pine, MathUtils.smoothstep(up, -0.52, 0.40))
          .lerp(ice, Math.min(1, powder * 1.12)).multiplyScalar(0.91 + 0.10 * tuft);
        row.push({
          x: lean + ux * radius - uz * (width + bend), y: h + droop + height, z: uz * radius + ux * (width + bend),
          nx: ux * 0.36 * (t - 0.4) - uz * side * 0.77, ny: up,
          nz: uz * 0.36 * (t - 0.4) + ux * side * 0.77, color,
        });
      }
      vertices.push(row);
    }
    for (let i = 0; i < sections; i++) for (let j = 0; j < slices; j++) {
      const a = vertices[i][j], b = vertices[i][(j + 1) % slices];
      const c = vertices[i + 1][j], d = vertices[i + 1][(j + 1) % slices];
      for (const vertex of [a, b, c, b, d, c]) {
        position.push(vertex.x, vertex.y, vertex.z);
        normals.push(vertex.nx, vertex.ny, vertex.nz);
        tint.push(vertex.color.r, vertex.color.g, vertex.color.b);
      }
    }
  }

  const crown = new BufferGeometry();
  crown.setAttribute('position', new Float32BufferAttribute(position, 3));
  crown.setAttribute('color', new Float32BufferAttribute(tint, 3));
  crown.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  const cylinder = new CylinderGeometry(0.014, 0.033, 0.83, level === 0 ? 7 : 4).translate(0, 0.405, 0);
  const trunk = cylinder.toNonIndexed();
  cylinder.dispose();
  const trunkColors = new Float32Array(trunk.getAttribute('position').count * 3);
  for (let i = 0; i < trunkColors.length; i += 3) wood.toArray(trunkColors, i);
  trunk.setAttribute('color', new Float32BufferAttribute(trunkColors, 3));
  trunk.deleteAttribute('uv');
  const combined = mergeGeometries([crown, trunk]);
  crown.dispose();
  trunk.dispose();
  combined.computeBoundingBox();
  return combined;
}

export interface ForestQuality {
  forestBudget: number;
  forestDistance: number;
  forestNear: number;
  forestMid: number;
}

type Region = { box: Box3; levels: Group[]; count: number; level: number; debug: Box3Helper };

export class Forest {
  readonly group = new Group();
  readonly counts = [0, 0, 0];
  private readonly regions: Region[] = [];
  private readonly detail: ForestQuality;
  private readonly definition: number;
  private readonly scratch = new Vector3();
  private readonly frustum = new Frustum();
  private readonly projection = new Matrix4();
  private lodDebug = false;

  constructor(owner: ResourceManager, library: MaterialLibrary, layout: EnvironmentLayout, detail: ForestQuality) {
    this.detail = detail;
    this.definition = detail.forestNear === 0 ? 1 : 0;
    const prototypes = Array.from({ length: 3 }, (_, species) => Array.from({ length: 3 }, (_, level) =>
      owner.own(prototype(species, Math.max(level, this.definition), layout.config.snowCoverage))));
    const material = library.standard({ vertexColors: true, roughness: 0.88, envMapIntensity: 0.42 });
    const debugMaterials = [0xf5a456, 0x55e0be, 0x659af9].map(color =>
      library.standard({ color, emissive: color, emissiveIntensity: 0.27, roughness: 1 }));
    const tiles = new Map<string, ForestTree[][]>();
    const close: ForestTree[] = [], distant: ForestTree[] = [];
    for (const tree of layout.trees) {
      const distance = Math.hypot(tree.x, tree.z);
      if (distance < 37) close.push(tree);
      else if (distance < detail.forestDistance) distant.push(tree);
    }
    const remainder = Math.max(0, detail.forestBudget - close.length);
    const available = close.slice(0, detail.forestBudget);
    for (let i = 0; i < Math.min(remainder, distant.length); i++) {
      available.push(distant[Math.floor(i * distant.length / remainder)]);
    }
    for (const tree of available) {
      const size = Math.hypot(tree.x, tree.z) < 31 ? 13 : 25;
      const key = [size, Math.floor(tree.x / size), Math.floor(tree.z / size)].join('/');
      let tile = tiles.get(key);
      if (!tile) tiles.set(key, tile = [[], [], []]);
      tile[tree.species].push(tree);
    }
    const actor = new Object3D(), dye = new Color(), bounds = new Box3();
    for (const tile of tiles.values()) {
      const box = new Box3();
      const levels = Array.from({ length: 3 }, () => new Group());
      let count = 0;
      for (let species = 0; species < 3; species++) {
        const trees = tile[species];
        if (!trees.length) continue;
        count += trees.length;
        for (let level = this.definition; level < 3; level++) {
          const batch = owner.own(new InstancedMesh(prototypes[species][level], material, trees.length));
          batch.userData.base = material;
          batch.userData.lod = debugMaterials[level];
          batch.name = 'Snowy conifers LOD ' + level;
          for (let i = 0; i < trees.length; i++) {
            const tree = trees[i];
            actor.position.set(tree.x, tree.y, tree.z);
            actor.rotation.set(0, tree.angle, 0);
            actor.scale.set(tree.width, tree.height, tree.width);
            actor.updateMatrix();
            batch.setMatrixAt(i, actor.matrix);
            const variation = 0.78 + tree.tint * 0.30;
            dye.setRGB(variation * 0.89, variation * 0.97, variation);
            batch.setColorAt(i, dye);
            bounds.copy(batch.geometry.boundingBox!).applyMatrix4(actor.matrix);
            box.union(bounds);
          }
          batch.computeBoundingSphere();
          levels[level].add(batch);
        }
      }
      const debug = owner.own(new Box3Helper(box, 0x78aac6));
      debug.visible = false;
      const initial = this.definition === 1 ? 1 : 2;
      for (let level = 0; level < levels.length; level++) levels[level].visible = level === initial;
      this.regions.push({ box, levels, count, level: initial, debug });
      this.group.add(...levels, debug);
    }
    this.group.name = 'Spatial conifer batches';
  }

  configure(lod: boolean, bounds: boolean) {
    if (this.lodDebug !== lod) {
      this.lodDebug = lod;
      for (const region of this.regions) for (const level of region.levels) for (const child of level.children) {
        const mesh = child as InstancedMesh;
        mesh.material = lod ? mesh.userData.lod : mesh.userData.base;
      }
    }
    for (const region of this.regions) region.debug.visible = bounds;
  }

  update(camera: PerspectiveCamera) {
    this.counts.fill(0);
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const region of this.regions) {
      const distance = region.box.getCenter(this.scratch).distanceTo(camera.position);
      const near = this.detail.forestNear + (region.level === 0 ? 3.2 : -1.2);
      const mid = this.detail.forestMid + (region.level <= 1 ? 4 : -2);
      const level = this.definition === 0 && distance < near ? 0 : distance < mid ? 1 : 2;
      const inRange = distance < this.detail.forestDistance + 8 && this.frustum.intersectsBox(region.box);
      region.levels[region.level].visible = false;
      region.levels[level].visible = inRange;
      region.level = level;
      if (inRange && this.group.visible) this.counts[level] += region.count;
    }
  }

  get available() { return this.regions.reduce((sum, region) => sum + region.count, 0); }
}
