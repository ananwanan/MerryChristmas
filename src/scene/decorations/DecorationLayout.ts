import { Box3, Vector3 } from 'three';
import type { EnvironmentLayout } from '../environment/EnvironmentLayout';
import { SeededRandom } from '../tree/SeededRandom';
import type { TreeAttachment, TreeModel } from '../tree/TreeModel';
import type { DecorationTheme } from './DecorationTheme';

export interface OrnamentPlacement {
  id: string;
  attachment: TreeAttachment;
  position: Vector3;
  radius: number;
  finish: number;
  yaw: number;
}

export interface BulbPlacement {
  id: string;
  position: Vector3;
  anchor: Vector3;
  phase: number;
  color: number;
}

export interface GiftPlacement {
  id: string;
  position: Vector3;
  size: Vector3;
  normal: Vector3;
  bounds: Box3;
  yaw: number;
  support?: string;
}

const tau = Math.PI * 2;
const spacing = 0.28;
const finishes = [0, 1, 0, 4, 1, 3, 0, 2, 1, 5];
const giftDesign = [
  [-0.65, 0.75, 0.51, 0.36, 0.39], [0.49, 0.72, 0.53, 0.43, 0.40],
  [-0.10, 1.10, 0.37, 0.24, 0.28], [-0.96, 1.15, 0.34, 0.22, 0.24],
  [0.97, 1.14, 0.34, 0.29, 0.27], [0.47, 1.40, 0.39, 0.17, 0.29],
  [-0.54, 1.51, 0.30, 0.33, 0.25], [0.00, 1.73, 0.35, 0.17, 0.27],
  [-0.65, 0.75, 0.27, 0.18, 0.23], [0.49, 0.72, 0.31, 0.15, 0.25],
];

export class DecorationLayout {
  readonly ornaments: OrnamentPlacement[] = [];
  readonly bulbs: BulbPlacement[] = [];
  readonly gifts: GiftPlacement[] = [];
  readonly star: Vector3;
  readonly signature: string;
  readonly rejected: number;
  collisions = 0;

  constructor(tree: TreeModel, readonly seed: number, readonly theme: DecorationTheme, environment?: EnvironmentLayout) {
    this.star = tree.topAnchor;
    const random = new SeededRandom(seed);
    const ranked = tree.candidates('ornament').map((attachment) => {
      const rng = random.fork(attachment.branchId);
      const angle = Math.atan2(attachment.position.z, attachment.position.x);
      const sector = Math.floor((angle + Math.PI) / tau * 12) % 12;
      const band = Math.min(7, Math.floor(attachment.height / tree.height * 8));
      return { attachment, bin: band * 12 + sector, score: rng.float() };
    }).sort((a, b) => a.score - b.score);
    const bins = Array.from({ length: 96 }, (_, index) => index).sort((a, b) => random.fork(30000 + a).float() - random.fork(30000 + b).float());
    const buckets = bins.map(bin => ranked.filter(item => item.bin === bin));
    const grid = new Map<string, OrnamentPlacement[]>();
    for (let rank = 0; rank < Math.max(...buckets.map(bucket => bucket.length)); rank++) {
      for (const bucket of buckets) {
        const item = bucket[rank];
        if (!item || this.ornaments.length >= 160) continue;
        const { attachment } = item;
        const rng = random.fork(attachment.branchId + 7800);
        const radius = Math.min(attachment.clearance * 0.86, rng.range(0.052, 0.098) * (1.10 - attachment.height / tree.height * 0.23));
        if (radius < 0.037) continue;
        const position = attachment.proposedCenter.clone();
        const x = Math.floor(position.x / spacing), y = Math.floor(position.y / spacing), z = Math.floor(position.z / spacing);
        let overlaps = false;
        for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
          for (const other of grid.get([x + i, y + j, z + k].join('/')) ?? []) {
            if (position.distanceToSquared(other.position) < (radius + other.radius + 0.048) ** 2) overlaps = true;
          }
        }
        if (overlaps) { this.collisions++; continue; }
        const entry = { id: 'ornament-' + attachment.id, attachment, position, radius,
          yaw: rng.range(0, tau), finish: finishes[rng.integer(0, finishes.length - 1)] };
        const key = [x, y, z].join('/');
        const entries = grid.get(key) ?? [];
        entries.push(entry);
        grid.set(key, entries);
        this.ornaments.push(entry);
      }
    }
    this.rejected = ranked.length - this.ornaments.length;
    const lights = tree.candidates('light');
    for (let i = 0; i < 660; i++) {
      const rng = random.fork(i + 65000);
      const t = i / 659;
      const y = tree.height * (0.17 + 0.765 * t + Math.sin(t * 106) * 0.011 * Math.sin(Math.PI * t)) + rng.range(-0.023, 0.023);
      const angle = t * tau * 11 + Math.sin(t * 30) * 0.42 + Math.sin(t * 121) * 0.18;
      const surface = tree.crownSurface(y, angle)!;
      const candidate = lights.reduce<TreeAttachment | undefined>((nearest, point) => {
        const d = point.proposedCenter.distanceToSquared(surface);
        return d < (nearest?.proposedCenter.distanceToSquared(surface) ?? 0.19 ** 2) ? point : nearest;
      }, undefined);
      const anchor = candidate ? surface.clone().lerp(candidate.proposedCenter, 0.44) : surface;
      const position = anchor.clone().add(new Vector3(Math.cos(angle), 0.55, Math.sin(angle)).multiplyScalar(0.023));
      this.bulbs.push({ id: 'bulb-' + i, position, anchor, phase: rng.float() * tau, color: rng.float() });
    }
    if (environment) {
      for (const [i, [dx, z, w, h, d]] of giftDesign.entries()) {
        const x = environment.gifts.x + dx;
        const worldZ = environment.gifts.z + z - 0.76;
        const yaw = random.fork(i + 78000).range(-0.30, 0.30);
        const halfX = (w * Math.cos(yaw) + d * Math.abs(Math.sin(yaw))) / 2 + 0.014;
        const halfZ = (d * Math.cos(yaw) + w * Math.abs(Math.sin(yaw))) / 2 + 0.014;
        const edge = Math.hypot(halfX, halfZ);
        if (Math.hypot(dx, worldZ - environment.gifts.z) + edge > environment.gifts.radius ||
          Math.hypot(x - tree.basePosition.x, worldZ - tree.basePosition.z) < edge + 0.18 ||
          Math.hypot(x - environment.characterSpawn.x, worldZ - environment.characterSpawn.z) < edge + 0.4 ||
          environment.path.distanceAt(x, worldZ) < edge + 0.22) continue;
        const support = i >= 8 ? this.gifts.find(gift => gift.id === 'gift-' + (i - 8)) : undefined;
        if (i >= 8 && !support) continue;
        const ground = support ? support.position.y + support.size.y + 0.10 : environment.terrain.heightAt(x, worldZ);
        const position = new Vector3(x, ground, worldZ);
        const bounds = new Box3(position.clone().add(new Vector3(-halfX, 0, -halfZ)), position.clone().add(new Vector3(halfX, h + 0.087, halfZ)));
        if (this.gifts.some(gift => gift.bounds.intersectsBox(bounds))) continue;
        this.gifts.push({ id: 'gift-' + i, position, size: new Vector3(w, h, d),
          normal: environment.terrain.normalAt(x, worldZ), bounds, yaw, support: support?.id });
      }
    }
    let hash = 0x811c9dc5;
    const summary = JSON.stringify([seed, theme, this.star.toArray(),
      this.ornaments.map(({ id, position, radius }) => [id, position.toArray(), radius]),
      this.bulbs.map(({ position }) => position.toArray()), this.gifts.map(({ position }) => position.toArray())]);
    for (const char of summary) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193);
    this.signature = 'm6-' + (hash >>> 0).toString(16).padStart(8, '0');
  }
}
