import { CatmullRomCurve3, MathUtils, Vector3 } from 'three';
import { SeededRandom } from '../tree/SeededRandom';
import type { EnvironmentConfig } from './EnvironmentConfig';

export interface TerrainSampler {
  heightAt(x: number, z: number): number;
  normalAt(x: number, z: number, out?: Vector3): Vector3;
}

type Spot = { x: number; z: number };
type Drift = Spot & { radius: number; rise: number };
export type ForestTree = Spot & { y: number; height: number; width: number; angle: number; species: number; tint: number };
export const clearingRadius = 5.15;

export class SnowPath {
  private readonly segments: { x: number; z: number; dx: number; dz: number; inverse: number }[] = [];
  readonly curve: CatmullRomCurve3;
  private readonly bounds: readonly number[];

  constructor(cottage: Spot, gate: Spot, seed: number) {
    const side = cottage.x < 0 ? -1 : 1;
    const bend = new SeededRandom(seed).fork(83).range(-0.36, 0.36);
    this.curve = new CatmullRomCurve3([
      new Vector3(-5.7 * side, 0, 19), new Vector3(-2.3 * side, 0, 8.8),
      new Vector3((1.65 + bend) * side, 0, 3.1), new Vector3(2.8 * side, 0, 0.6),
      new Vector3(gate.x * 0.67 + 1.45 * side, 0, gate.z * 0.54 + 0.6),
      new Vector3(gate.x, 0, gate.z), new Vector3((gate.x + cottage.x) / 2, 0, (gate.z + cottage.z) / 2),
    ]);
    const points = this.curve.getSpacedPoints(64);
    this.bounds = [Math.min(...points.map(p => p.x)) - 3, Math.max(...points.map(p => p.x)) + 3,
      Math.min(...points.map(p => p.z)) - 3, Math.max(...points.map(p => p.z)) + 3];
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], dx = points[i].x - a.x, dz = points[i].z - a.z;
      this.segments.push({ x: a.x, z: a.z, dx, dz, inverse: 1 / Math.max(1e-8, dx * dx + dz * dz) });
    }
  }

  distanceAt(x: number, z: number) {
    const [left, right, back, front] = this.bounds;
    if (x < left || x > right || z < back || z > front) return Infinity;
    let closest = Infinity;
    for (const s of this.segments) {
      const dx = x - s.x, dz = z - s.z;
      const t = Math.max(0, Math.min(1, (dx * s.dx + dz * s.dz) * s.inverse));
      closest = Math.min(closest, (dx - t * s.dx) ** 2 + (dz - t * s.dz) ** 2);
    }
    return Math.sqrt(closest);
  }
}

export class TerrainHeightField implements TerrainSampler {
  private readonly phase: number;
  private readonly drifts: Drift[];
  private readonly roots = new Map<number, ForestTree>();
  readonly cottageFloor: number;

  constructor(private readonly config: EnvironmentConfig, readonly path: SnowPath, private readonly cottage: Spot) {
    const random = new SeededRandom(config.seed).fork(42);
    this.phase = random.range(-Math.PI, Math.PI);
    this.cottageFloor = this.rolling(cottage.x, cottage.z);
    this.drifts = Array.from({ length: 45 }, () => {
      const x = random.range(-21, 21), z = random.range(-21, 17);
      return { x, z, radius: random.range(0.55, 2.8), rise: random.range(0.07, 0.45) };
    }).filter(p => Math.hypot(p.x, p.z) > 2.5 && Math.hypot(p.x - cottage.x, p.z - cottage.z) > 3.8);
  }

  private rolling(x: number, z: number) {
    const phase = this.phase;
    return this.config.terrainRoughness * (
      0.70 * Math.sin(x * 0.073 + z * 0.082 + phase) * Math.sin(z * 0.105 - phase) +
      0.31 * Math.cos(x * 0.29 - z * 0.18 + phase) * Math.sin(z * 0.34 + x * 0.12) +
      0.085 * Math.sin(x * 0.96 + z * 0.63) * Math.cos(z * 0.83 - x * 0.33 + phase) +
      0.021 * Math.sin(x * 2.7 + z * 2.2 + phase) * Math.sin(z * 2.19 - x * 1.1));
  }

  addRoots(trees: readonly ForestTree[]) {
    for (const tree of trees) this.roots.set(cellKey(Math.floor(tree.x / cell), Math.floor(tree.z / cell)), tree);
  }

  heightAt(x: number, z: number) {
    const d = Math.hypot(x, z);
    const houseDistance = Math.hypot(x - this.cottage.x, z - this.cottage.z);
    let bank = 0;
    if (d < 34) for (const drift of this.drifts) {
      const u = ((x - drift.x) ** 2 + (z - drift.z) ** 2) / drift.radius ** 2;
      if (u < 1) bank += drift.rise * (1 - u) ** 2;
    }
    if (houseDistance < 5.3) bank += 0.18 * Math.exp(-((houseDistance - 3.8) ** 2) / 0.55) * (0.65 + 0.35 * Math.sin(z * 1.6));
    const cx = Math.floor(x / cell), cz = Math.floor(z / cell);
    if (d > clearingRadius - 1) for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) {
      const tree = this.roots.get(cellKey(i, j));
      if (!tree) continue;
      const u = ((tree.x - x) ** 2 + (tree.z - z) ** 2) / (0.63 + tree.width * 0.29) ** 2;
      if (u < 1) bank += 0.24 * (1 - u) ** 2;
    }
    const path = 1 - MathUtils.smoothstep(this.path.distanceAt(x, z), 0.35, 1.13);
    const natural = this.rolling(x, z) + bank * this.config.snowDepth * (1.8 - 1.65 * path) - path * this.config.snowDepth * 0.25;
    const cottage = MathUtils.lerp(this.cottageFloor, natural, MathUtils.smoothstep(houseDistance, 3.62, 5.0));
    return MathUtils.lerp(-0.023, cottage, MathUtils.smoothstep(d, 1.3, 4.6));
  }

  normalAt(x: number, z: number, out = new Vector3()) {
    const step = 0.06;
    return out.set(this.heightAt(x - step, z) - this.heightAt(x + step, z), step * 2,
      this.heightAt(x, z - step) - this.heightAt(x, z + step)).normalize();
  }
}

const cell = 2.8;
const cellKey = (x: number, z: number) => x + z * 1024;

export class EnvironmentLayout {
  readonly cottage: Spot;
  readonly entry: Spot;
  readonly path: SnowPath;
  readonly terrain: TerrainHeightField;
  readonly trees: readonly ForestTree[];
  readonly lanterns: readonly Spot[];
  readonly gifts = { x: 0, z: 0.76, radius: 1.35 };
  readonly characterSpawn = { x: 1.8, z: 2.2 };
  readonly signature: string;

  constructor(readonly config: EnvironmentConfig) {
    const [x, z] = config.cottagePosition;
    this.cottage = { x, z };
    this.entry = this.cottageToWorld(0, 2.65);
    this.path = new SnowPath(this.cottage, this.entry, config.seed);
    this.terrain = new TerrainHeightField(config, this.path, this.cottage);
    const random = new SeededRandom(config.seed).fork(912);
    const trees: ForestTree[] = [];
    const grid = new Map<number, ForestTree>();
    const limit = Math.ceil(config.forestDistance / cell);
    for (let j = -limit; j <= limit; j++) for (let i = -limit; i <= limit; i++) {
      const rng = random.fork(cellKey(i, j));
      const x = (i + rng.float()) * cell, z = (j + rng.float()) * cell;
      const distance = Math.hypot(x, z);
      const frontClearing = z > -2 ? (1 - MathUtils.smoothstep(Math.abs(x), 5, 12)) * 12 : 0;
      const dx = x - this.entry.x, dz = z - this.entry.z;
      const front = dx * Math.sin(config.cottageRotation) + dz * Math.cos(config.cottageRotation);
      const across = dx * Math.cos(config.cottageRotation) - dz * Math.sin(config.cottageRotation);
      if (front > -0.13 && front < 6.4 && Math.abs(across) < 3.03 + front * 0.16) continue;
      const density = (0.72 + Math.sin(x * 0.19 + z * 0.076) * Math.cos(z * 0.26) * 0.24) *
        (1 - MathUtils.smoothstep(distance, 34, 117) * 0.57) * config.forestDensity;
      if (rng.float() > density || distance < clearingRadius + frontClearing || distance > config.forestDistance ||
        Math.hypot(x - this.cottage.x, z - this.cottage.z) < 4.7 || this.path.distanceAt(x, z) < 1.53) continue;
      const spacing = distance < 30 ? 2.15 : 2.45;
      let spaced = true;
      for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) {
        const near = grid.get(cellKey(a, b));
        if (near && (near.x - x) ** 2 + (near.z - z) ** 2 < spacing ** 2) spaced = false;
      }
      if (!spaced || this.terrain.normalAt(x, z).y < 0.81) continue;
      const species = rng.integer(0, 2);
      const height = [5.3, 6.5, 3.6][species] * (1 + rng.centered() * config.forestScaleVariation * 0.62);
      const tree = { x, z, y: 0, species, height, width: height * [0.91, 0.7, 1.03][species], angle: rng.range(0, Math.PI * 2), tint: rng.float() };
      trees.push(tree);
      grid.set(cellKey(i, j), tree);
    }
    this.terrain.addRoots(trees);
    for (const tree of trees) tree.y = this.terrain.heightAt(tree.x, tree.z) - 0.055;
    this.trees = trees.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
    this.lanterns = [0.25, 0.47, 0.64, 0.79].map((u, i) => {
      const p = this.path.curve.getPointAt(u);
      const tangent = this.path.curve.getTangentAt(u);
      const offset = i % 2 ? -0.91 : 0.91;
      return { x: p.x - tangent.z * offset, z: p.z + tangent.x * offset };
    });
    let hash = 2166136261;
    for (const value of [config.seed, config.terrainRoughness, config.snowDepth, config.terrainSize,
      x, z, config.cottageRotation, ...trees.flatMap(t => [t.x, t.y, t.z, t.height, t.species])]) {
      hash = Math.imul(hash ^ Math.round(value * 1000), 16777619);
    }
    this.signature = (hash >>> 0).toString(16).padStart(8, '0');
  }

  cottageToLocal(x: number, z: number): Spot {
    const angle = this.config.cottageRotation, dx = x - this.cottage.x, dz = z - this.cottage.z;
    return { x: dx * Math.cos(angle) - dz * Math.sin(angle), z: dx * Math.sin(angle) + dz * Math.cos(angle) };
  }

  cottageToWorld(x: number, z: number): Spot {
    const angle = this.config.cottageRotation;
    return { x: this.cottage.x + x * Math.cos(angle) + z * Math.sin(angle),
      z: this.cottage.z - x * Math.sin(angle) + z * Math.cos(angle) };
  }
}
