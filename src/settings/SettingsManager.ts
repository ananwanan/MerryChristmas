import { qualityPresets, type Quality } from './QualityPreset';
import { lightingPresets, type LightingPreset } from '../renderer/lighting/LightingPreset';
import { renderViews, type RenderView } from '../renderer/RenderView';

import { particleViews, type ParticleView } from '../particles/ParticleData';
import { defaultEnvironmentConfig } from '../scene/environment/EnvironmentConfig';
import { decorationThemes, lightAnimations, type DecorationTheme, type LightAnimation } from '../scene/decorations/DecorationTheme';
import { windPresets } from '../particles/WindField';
import { audioDefaults, validateAudio } from '../audio/AudioSettings';

const key = 'merrychristmas.settings';
const defaults = {
  ...audioDefaults,
  reducedMotion: false, version: 1, quality: 'High' as Quality, exposure: 1, postProcessing: true, bloom: true,
  threshold: 1.65, strength: 0.15, radius: 0.28, debug: false, keyIntensity: 2.15, shadows: true,
  lightingPreset: 'Winter Night' as LightingPreset, environmentIntensity: 0.34, foliageTransmission: true,
  ambientOcclusion: true, aoStrength: 0.62, aoRadius: 0.28, aoDetail: 'Preset' as 'Preset' | 'Low' | 'High',
  depthOfField: false, autoFocus: true, focusDistance: 1, aperture: 0.26, maxBlur: 10,
  colorGrading: true, antialiasing: true, renderView: 'beauty' as RenderView,
  particlesEnabled: true, magicRibbonEnabled: true, sparklesEnabled: true, snowEnabled: true,
  snowDensity: 0.85, windStrength: windPresets.Breeze as number, magicIntensity: 1, particleSpeed: 1,
  particleView: 'beauty' as ParticleView,
  environmentEnabled: true, environmentSeed: defaultEnvironmentConfig.seed,
  terrainEnabled: true, terrainWireframe: false, forestEnabled: true, forestLodDebug: false, forestBounds: false,
  cottageEnabled: true, cottageLighting: true, cottageWindowIntensity: defaultEnvironmentConfig.cottageWindowIntensity,
  chimneySmoke: true, starsEnabled: true, moonEnabled: true, auroraEnabled: true,
  auroraIntensity: defaultEnvironmentConfig.auroraIntensity, cloudEnabled: true,
  fogDensity: defaultEnvironmentConfig.fogDensity, lanternsEnabled: true,
  decorationsEnabled: true, decorationSeed: 20261206, bulbTheme: '' as DecorationTheme | '', decorationTheme: 'Classic Christmas' as DecorationTheme,
  ornamentsEnabled: true, fairyLightsEnabled: true, fairyLightAnimation: 'Gentle Breathing' as LightAnimation,
  fairyLightIntensity: 1, practicalLightsEnabled: true, starEnabled: true, giftsEnabled: true, propsEnabled: true,
  decorationBounds: false,
  cocoEnabled: true, cocoSeed: 20261205, cocoAppearance: 'Public' as 'Public' | 'Private',
  cocoAutonomousBehavior: true, cocoInteractionEnabled: true, cocoAnimationEnabled: true, cocoFurEnabled: true,
  cocoDebugBounds: false, cocoDebugSkeleton: false,
};
export type Settings = typeof defaults;

export function validateSettings(value: unknown): Settings {
  if (typeof value !== 'object' || value === null) return { ...defaults };
  const data = value as Record<string, unknown>;
  if (data.version !== defaults.version) return { ...defaults };
  function numeric(field: keyof Settings, min: number, max: number) {
    const candidate = data[field];
    return typeof candidate === 'number' && Number.isFinite(candidate)
      ? Math.min(max, Math.max(min, candidate)) : defaults[field] as number;
  }
  function toggle(field: keyof Settings) {
    const candidate = data[field];
    return typeof candidate === 'boolean' ? candidate : Boolean(defaults[field]);
  }
  return {
    ...validateAudio(data),
    version: 1,
    quality: typeof data.quality === 'string' && Object.hasOwn(qualityPresets, data.quality)
      ? data.quality as Quality : defaults.quality,
    exposure: numeric('exposure', 0.25, 2),
    threshold: numeric('threshold', 0.5, 3),
    strength: numeric('strength', 0, 1),
    radius: numeric('radius', 0, 1),
    keyIntensity: numeric('keyIntensity', 0, 6),
    postProcessing: toggle('postProcessing'), bloom: toggle('bloom'), reducedMotion: toggle('reducedMotion'), debug: toggle('debug'), shadows: toggle('shadows'),
    lightingPreset: typeof data.lightingPreset === 'string' && Object.hasOwn(lightingPresets, data.lightingPreset)
      ? data.lightingPreset as LightingPreset : defaults.lightingPreset,
    environmentIntensity: numeric('environmentIntensity', 0, 2),
    foliageTransmission: toggle('foliageTransmission'),
    ambientOcclusion: toggle('ambientOcclusion'), aoStrength: numeric('aoStrength', 0, 1),
    aoRadius: numeric('aoRadius', 0.06, 0.8),
    aoDetail: data.aoDetail === 'Low' || data.aoDetail === 'High' ? data.aoDetail : defaults.aoDetail,
    depthOfField: toggle('depthOfField'), autoFocus: toggle('autoFocus'),
    focusDistance: numeric('focusDistance', 0.08, 100), aperture: numeric('aperture', 0, 1),
    maxBlur: numeric('maxBlur', 0, 22),
    particlesEnabled: toggle('particlesEnabled'), magicRibbonEnabled: toggle('magicRibbonEnabled'),
    sparklesEnabled: toggle('sparklesEnabled'), snowEnabled: toggle('snowEnabled'),
    snowDensity: numeric('snowDensity', 0, 1), windStrength: numeric('windStrength', 0, 2),
    magicIntensity: numeric('magicIntensity', 0, 2), particleSpeed: numeric('particleSpeed', 0, 2),
    environmentEnabled: toggle('environmentEnabled'), environmentSeed: Math.round(numeric('environmentSeed', 0, 0xffffffff)),
    terrainEnabled: toggle('terrainEnabled'), terrainWireframe: toggle('terrainWireframe'),
    forestEnabled: toggle('forestEnabled'), forestLodDebug: toggle('forestLodDebug'), forestBounds: toggle('forestBounds'),
    cottageEnabled: toggle('cottageEnabled'), cottageLighting: toggle('cottageLighting'),
    cottageWindowIntensity: numeric('cottageWindowIntensity', 0, 2), chimneySmoke: toggle('chimneySmoke'),
    starsEnabled: toggle('starsEnabled'), moonEnabled: toggle('moonEnabled'), auroraEnabled: toggle('auroraEnabled'),
    auroraIntensity: numeric('auroraIntensity', 0, 2), cloudEnabled: toggle('cloudEnabled'),
    fogDensity: numeric('fogDensity', 0, 0.085), lanternsEnabled: toggle('lanternsEnabled'),
    decorationsEnabled: toggle('decorationsEnabled'), decorationSeed: Math.round(numeric('decorationSeed', 0, 0xffffffff)),
    bulbTheme: decorationThemes.find(theme => theme === data.bulbTheme) ?? '',
    decorationTheme: decorationThemes.find(theme => theme === data.decorationTheme) ?? defaults.decorationTheme,
    ornamentsEnabled: toggle('ornamentsEnabled'), fairyLightsEnabled: toggle('fairyLightsEnabled'),
    fairyLightAnimation: lightAnimations.find(animation => animation === data.fairyLightAnimation) ?? defaults.fairyLightAnimation,
    fairyLightIntensity: numeric('fairyLightIntensity', 0, 2), practicalLightsEnabled: toggle('practicalLightsEnabled'),
    starEnabled: toggle('starEnabled'), giftsEnabled: toggle('giftsEnabled'), propsEnabled: toggle('propsEnabled'),
    decorationBounds: toggle('decorationBounds'),
    cocoEnabled: toggle('cocoEnabled'), cocoSeed: Math.round(numeric('cocoSeed', 0, 0xffffffff)),
    cocoAppearance: data.cocoAppearance === 'Private' ? 'Private' : 'Public',
    cocoAutonomousBehavior: toggle('cocoAutonomousBehavior'), cocoInteractionEnabled: toggle('cocoInteractionEnabled'),
    cocoAnimationEnabled: toggle('cocoAnimationEnabled'), cocoFurEnabled: toggle('cocoFurEnabled'),
    cocoDebugBounds: toggle('cocoDebugBounds'), cocoDebugSkeleton: toggle('cocoDebugSkeleton'),
    particleView: particleViews.find((view) => view === data.particleView) ?? defaults.particleView,
    colorGrading: toggle('colorGrading'), antialiasing: toggle('antialiasing'),
    renderView: renderViews.find((view) => view === data.renderView) ?? defaults.renderView,
  };
}

export class SettingsManager {
  private settings = { ...defaults };

  constructor(private readonly persistent = true) {
    if (!persistent) return;
    try { this.settings = validateSettings(JSON.parse(localStorage.getItem(key) ?? 'null')); }
    catch { /* Storage may be disabled or corrupted. */ }
  }

  get current(): Readonly<Settings> { return this.settings; }

  update(patch: Partial<Settings>, persist = true) {
    this.settings = validateSettings({ ...this.settings, ...patch });
    if (persist) this.save();
  }

  reset() {
    this.settings = { ...defaults };
    this.save();
  }

  private save() {
    if (!this.persistent) return;
    try { localStorage.setItem(key, JSON.stringify(this.settings)); }
    catch { /* The active settings still apply. */ }
  }
}
