import { qualityPresets, type Quality } from '../../settings/QualityPreset';

export const crownProfiles = ['Classic', 'Natural', 'Slender'] as const;
export type CrownStyle = typeof crownProfiles[number];

export interface TreeConfig {
  seed: number;
  height: number;
  trunkRadius: number;
  trunkTaper: number;
  crownWidth: number;
  crownProfile: CrownStyle;
  branchLevels: number;
  primaryBranchDensity: number;
  secondaryBranchDensity: number;
  tertiaryBranchDensity: number;
  branchLengthVariation: number;
  branchAngleVariation: number;
  branchDroop: number;
  branchCurvature: number;
  needleLength: number;
  needleWidth: number;
  needleDensity: number;
  needleColorVariation: number;
  snowCoverage: number;
  snowThickness: number;
  asymmetry: number;
  topShape: number;
  quality: Quality;
  foliagePartition: 'regions' | 'whole';
}

export const defaultTreeConfig: Readonly<TreeConfig> = Object.freeze({
  seed: 20261204, height: 4.5, trunkRadius: 0.076, trunkTaper: 1.4,
  crownWidth: 2.7, crownProfile: 'Natural', branchLevels: 3,
  primaryBranchDensity: 21, secondaryBranchDensity: 14, tertiaryBranchDensity: 8,
  branchLengthVariation: 0.23, branchAngleVariation: 0.42,
  branchDroop: 0.27, branchCurvature: 0.32,
  needleLength: 0.054, needleWidth: 0.0041, needleDensity: 1,
  needleColorVariation: 0.67, snowCoverage: 0.24, snowThickness: 0.023,
  asymmetry: 0.13, topShape: 0.58, quality: 'High', foliagePartition: 'regions',
});

const ranges = {
  seed: [0, 0xffffffff], height: [2, 8], trunkRadius: [0.025, 0.23], trunkTaper: [0.75, 2.5],
  crownWidth: [0.85, 5], branchLevels: [1, 3], primaryBranchDensity: [8, 24],
  secondaryBranchDensity: [4, 15], tertiaryBranchDensity: [3, 9],
  branchLengthVariation: [0, 0.56], branchAngleVariation: [0, 0.8], branchDroop: [0, 0.8],
  branchCurvature: [0, 0.65], needleLength: [0.018, 0.072], needleWidth: [0.001, 0.006],
  needleDensity: [0.3, 1.65], needleColorVariation: [0, 1], snowCoverage: [0, 0.85],
  snowThickness: [0, 0.075], asymmetry: [0, 0.28], topShape: [0.15, 1],
} as const satisfies Record<Exclude<keyof TreeConfig, 'quality' | 'crownProfile' | 'foliagePartition'>, readonly [number, number]>;

export function treeConfig(overrides: Partial<TreeConfig> = {}): Readonly<TreeConfig> {
  for (const field of Object.keys(overrides)) {
    if (!Object.hasOwn(defaultTreeConfig, field)) throw new RangeError('Unknown tree parameter: ' + field);
  }
  const config = { ...defaultTreeConfig, ...overrides };
  for (const field of Object.keys(ranges) as (keyof typeof ranges)[]) {
    const [min, max] = ranges[field];
    if (!Number.isFinite(config[field]) || config[field] < min || config[field] > max) {
      throw new RangeError(field + ' must be in [' + min + ', ' + max + ']');
    }
  }
  for (const field of ['seed', 'branchLevels', 'primaryBranchDensity', 'secondaryBranchDensity', 'tertiaryBranchDensity'] as const) {
    if (!Number.isInteger(config[field])) throw new RangeError(field + ' must be an integer');
  }
  if (!crownProfiles.includes(config.crownProfile)) throw new RangeError('Unknown crown profile');
  if (!Object.hasOwn(qualityPresets, config.quality)) throw new RangeError('Unknown tree quality');
  if (config.foliagePartition !== 'regions' && config.foliagePartition !== 'whole') {
    throw new RangeError('Unknown foliage partition');
  }
  return Object.freeze(config);
}

export function treeShapeKey(config: Readonly<TreeConfig>) {
  const { quality: _quality, snowCoverage: _snow, snowThickness: _thickness, foliagePartition: _partition, ...shape } = config;
  return JSON.stringify(shape);
}
