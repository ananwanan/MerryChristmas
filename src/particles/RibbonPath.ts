import { Vector3 } from 'three';
import { SeededRandom } from '../scene/tree/SeededRandom';
import type { TreeModel } from '../scene/tree/TreeModel';

const tau = 2 * Math.PI;
const sampleCount = 513;
export const ribbonTurns = 4.65;

/** Positions in tree-local meters, resampled at equal arc-length intervals. */
export class RibbonPath {
  readonly samples = new Float32Array(sampleCount * 4);
  readonly count = sampleCount;
  readonly length: number;

  constructor(model: TreeModel, turns = ribbonTurns) {
    turns = Number.isFinite(turns) ? Math.min(7, Math.max(2, turns)) : ribbonTurns;
    const phase = new SeededRandom(model.config.seed).fork(41).range(-Math.PI, Math.PI);
    const { height, maximumCrownRadius: radius } = model;
    const baseHeight = model.basePosition.y;
    const top = model.topAnchor;
    const position = new Vector3();
    const radii = new Float64Array(sampleCount);
    const points: Vector3[] = [];
    const distances = new Float64Array(sampleCount);

    for (let i = 0; i < sampleCount; i++) {
      const u = i / (sampleCount - 1);
      const y = baseHeight + (height - baseHeight) * (0.145 + u * 0.835 + 0.010 * Math.sin(u * tau * 3.1));
      const angle = phase + tau * turns * u + 0.12 * Math.sin(u * tau * 4.2);
      model.crownSurface(y, angle, position);
      radii[i] = model.crownRadius(y, angle);
      points.push(position.clone());
    }
    for (let i = 0; i < sampleCount; i++) {
      const u = i / (sampleCount - 1);
      const angle = phase + tau * turns * u + 0.12 * Math.sin(u * tau * 4.2);
      // Bridge gaps with a weighted envelope while keeping the azimuth and trunk offset.
      let smooth = 0;
      let totalWeight = 0;
      for (let offset = -12; offset <= 12; offset++) {
        const weight = 13 - Math.abs(offset);
        smooth += weight * radii[Math.max(0, Math.min(sampleCount - 1, i + offset))];
        totalWeight += weight;
      }
      const point = points[i];
      const clearance = Math.max(0.042, radius * (0.085 - 0.030 * u));
      const offset = smooth / totalWeight - radii[i] + clearance +
        radius * 0.020 * Math.sin(phase + u * tau * 7.3);
      point.x += Math.cos(angle) * offset;
      point.z += Math.sin(angle) * offset;
      if (u > 0.973) {
        const finish = (u - 0.973) / 0.027;
        point.lerp(top, finish * finish * 0.82);
      }
      if (i) distances[i] = distances[i - 1] + point.distanceTo(points[i - 1]);
    }
    this.length = distances[sampleCount - 1];
    let segment = 1;
    for (let i = 0; i < sampleCount; i++) {
      const distance = this.length * i / (sampleCount - 1);
      while (distances[segment] < distance) segment++;
      const blend = (distance - distances[segment - 1]) / (distances[segment] - distances[segment - 1]);
      position.lerpVectors(points[segment - 1], points[segment], blend);
      position.toArray(this.samples, i * 4);
      const progress = i / (sampleCount - 1);
      this.samples[i * 4 + 3] = (0.58 + 0.42 * (1 - progress)) *
        (0.78 + 0.22 * Math.sin(progress * tau * 5.3 + phase));
    }
  }

  point(progress: number, target = new Vector3()) {
    const index = Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0)) * (this.count - 1);
    const start = Math.min(this.count - 2, Math.floor(index));
    const offset = start * 4;
    const blend = index - start;
    return target.set(
      this.samples[offset] + (this.samples[offset + 4] - this.samples[offset]) * blend,
      this.samples[offset + 1] + (this.samples[offset + 5] - this.samples[offset + 1]) * blend,
      this.samples[offset + 2] + (this.samples[offset + 6] - this.samples[offset + 2]) * blend,
    );
  }
}
