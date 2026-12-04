import { qualityPresets, type Quality } from './QualityPreset';

const key = 'merrychristmas.settings';
const defaults = {
  version: 1, quality: 'High' as Quality, exposure: 1, postProcessing: true, bloom: true,
  threshold: 1.8, strength: 0.19, radius: 0.36, debug: false, keyIntensity: 2.15, shadows: true,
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
  return {
    version: 1,
    quality: typeof data.quality === 'string' && Object.hasOwn(qualityPresets, data.quality)
      ? data.quality as Quality : defaults.quality,
    exposure: numeric('exposure', 0.25, 2),
    threshold: numeric('threshold', 0.5, 3),
    strength: numeric('strength', 0, 1),
    radius: numeric('radius', 0, 1),
    keyIntensity: numeric('keyIntensity', 0, 6),
    postProcessing: typeof data.postProcessing === 'boolean' ? data.postProcessing : defaults.postProcessing,
    bloom: typeof data.bloom === 'boolean' ? data.bloom : defaults.bloom,
    debug: typeof data.debug === 'boolean' ? data.debug : defaults.debug,
    shadows: typeof data.shadows === 'boolean' ? data.shadows : defaults.shadows,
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

  update(patch: Partial<Settings>) {
    this.settings = validateSettings({ ...this.settings, ...patch });
    this.save();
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
