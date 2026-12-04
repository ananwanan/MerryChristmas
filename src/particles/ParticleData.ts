import { SeededRandom } from '../scene/tree/SeededRandom';

export const particleKinds = ['ribbon', 'sparkles', 'far', 'mid', 'near'] as const;
export type ParticleKind = typeof particleKinds[number];
export type ParticleBudget = Readonly<{
  [kind in ParticleKind]: number;
} & { pathSamples: number; detail: number }>;

export const particleViews = ['beauty', 'volumes', 'color', 'alpha', 'depth'] as const;
export type ParticleView = typeof particleViews[number];

export function particleData(seed: number, kind: ParticleKind, count: number) {
  const random = new SeededRandom(seed).fork(5401 + particleKinds.indexOf(kind));
  const phase = new Float32Array(count * 4);
  const shape = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    phase.set([random.float(), random.float(), random.float(), random.range(4, 19)], i * 4);
    shape.set([random.float(), random.float(), random.float(), random.float()], i * 4);
  }
  return { phase, shape };
}
