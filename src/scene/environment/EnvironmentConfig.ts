import { qualityPresets, type Quality } from '../../settings/QualityPreset';

export const defaultEnvironmentConfig = {
  seed: 128305, terrainSize: 256, terrainDetail: 1, terrainRoughness: 1,
  snowCoverage: 0.96, snowDepth: 0.28, forestDensity: 1, forestDistance: 115,
  forestScaleVariation: 0.72, cottageEnabled: true, cottagePosition: [6.2, -8.1] as readonly [number, number],
  cottageRotation: -0.24, cottageWindowIntensity: 1, lanternsEnabled: true, moonEnabled: true,
  moonPhase: 0.88, starsEnabled: true, auroraEnabled: true, auroraIntensity: 0.72,
  auroraSpeed: 1, auroraQuality: 2, cloudCoverage: 0.32, fogDensity: 0.026, smokeEnabled: true,
  quality: 'High' as Quality,
};

export type EnvironmentConfig = Readonly<typeof defaultEnvironmentConfig>;

export function environmentConfig(input: Partial<EnvironmentConfig> = {}): EnvironmentConfig {
  function number(value: unknown, fallback: number, min: number, max: number) {
    const finite = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
    return Math.max(min, Math.min(max, finite));
  }
  const n = (key: { [K in keyof EnvironmentConfig]: EnvironmentConfig[K] extends number ? K : never }[keyof EnvironmentConfig],
    min: number, max: number) => number(input[key], defaultEnvironmentConfig[key], min, max);
  const b = (key: { [K in keyof EnvironmentConfig]: EnvironmentConfig[K] extends boolean ? K : never }[keyof EnvironmentConfig]) =>
    typeof input[key] === 'boolean' ? input[key] : defaultEnvironmentConfig[key];
  const pos = Array.isArray(input.cottagePosition) ? input.cottagePosition : defaultEnvironmentConfig.cottagePosition;
  let x = number(pos[0], 6.2, -27, 27);
  const z = number(pos[1], -8.1, -28, -6.2);
  if (Math.hypot(x, z) < 9.6) x = (x < 0 ? -1 : 1) * Math.sqrt(9.6 ** 2 - z ** 2);
  const terrainSize = n('terrainSize', 84, 300);
  return {
    seed: Math.round(n('seed', 0, 0xffffffff)), terrainSize, terrainDetail: n('terrainDetail', 0.5, 1.4),
    terrainRoughness: n('terrainRoughness', 0, 2), snowCoverage: n('snowCoverage', 0, 1), snowDepth: n('snowDepth', 0, 0.8),
    forestDensity: n('forestDensity', 0, 1.25), forestDistance: n('forestDistance', 20, Math.min(130, terrainSize * 0.48)),
    forestScaleVariation: n('forestScaleVariation', 0, 1), cottageEnabled: b('cottageEnabled'),
    cottagePosition: [x, z], cottageRotation: n('cottageRotation', -Math.PI, Math.PI),
    cottageWindowIntensity: n('cottageWindowIntensity', 0, 2), lanternsEnabled: b('lanternsEnabled'),
    moonEnabled: b('moonEnabled'), moonPhase: n('moonPhase', 0, 1), starsEnabled: b('starsEnabled'),
    auroraEnabled: b('auroraEnabled'), auroraIntensity: n('auroraIntensity', 0, 2), auroraSpeed: n('auroraSpeed', 0, 2),
    auroraQuality: Math.round(n('auroraQuality', 0, 2)), cloudCoverage: n('cloudCoverage', 0, 1),
    fogDensity: n('fogDensity', 0, 0.085), smokeEnabled: b('smokeEnabled'),
    quality: typeof input.quality === 'string' && Object.hasOwn(qualityPresets, input.quality) ? input.quality : 'High',
  };
}
