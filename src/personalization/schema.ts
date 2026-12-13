import example from '../../config/christmas.example.json' with { type: 'json' };
import { decorationThemes, type DecorationTheme } from '../scene/decorations/DecorationTheme.ts';
import type { Settings } from '../settings/SettingsManager';

export const themes = {
  'Classic Christmas': ['Classic Christmas', 'Winter Night', 1, 0.85],
  'Golden Romance': ['Golden Elegance', 'Golden Christmas', 1.4, 0.38],
  'Winter Wonderland': ['Winter Wonderland', 'Winter Night', 1.25, 1],
  'Cozy Christmas': ['Colorful Christmas', 'Golden Christmas', 0.85, 0.65],
  'Silent Night': ['Winter Wonderland', 'Moonlit Forest', 0.45, 0.25],
} as const;
export const layouts = ['Cinematic Landscape', 'Romantic Portrait', 'Minimal Gold', 'Winter Story'] as const;
export const sizes = ['1920x1080', '2560x1440', '3840x2160', '1080x1920', '2160x3840', '1080x1080'] as const;
export const languages = ['中文', 'English', 'Bilingual'] as const;
type Gift<Id extends string> = Omit<(typeof example.gifts)[number], 'id'> & { id: Id };
export type Card = Omit<typeof example, 'version' | 'gifts' | 'theme' | 'lights' | 'ornaments' | 'layout' | 'size' | 'language'> & {
  version: 1;
  gifts: [Gift<'gift-2'>, Gift<'gift-3'>, Gift<'gift-4'>];
  theme: keyof typeof themes;
  lights: DecorationTheme;
  ornaments: DecorationTheme;
  layout: (typeof layouts)[number];
  size: (typeof sizes)[number];
  language: (typeof languages)[number];
};
export function sceneSettings(c: Card): Partial<Settings> {
  const [, lightingPreset, fairyLightIntensity] = themes[c.theme];
  return {
    lightingPreset,
    fairyLightIntensity,
    decorationTheme: c.ornaments,
    bulbTheme: c.lights,
    snowDensity: c.snow,
    cocoEnabled: c.cat,
    cottageEnabled: c.cottage,
    auroraEnabled: c.aurora,
    musicMuted: !c.music,
    sfxMuted: !c.effects,
  };
}

export const limits: Record<string, number> = {
  recipient: 32,
  sender: 32,
  pet: 24,
  title: 64,
  subtitle: 96,
  body: 360,
  signature: 48,
  date: 10,
  ending: 200,
  name: 24,
};
export const maxBytes = 16384;
const choices: Record<string, readonly string[]> = {
  theme: Object.keys(themes),
  lights: decorationThemes,
  ornaments: decorationThemes,
  language: languages,
  layout: layouts,
  size: sizes,
};
function invalid(key = 'file'): never {
  throw new Error('Invalid ' + key);
}

// Walk only the exact schema. No recursion into user-defined keys or objects.
export function parseCard(raw: string): Card {
  if (raw.length > maxBytes || new TextEncoder().encode(raw).length > maxBytes) invalid();
  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    invalid();
  }
  if (value?.version === 0) value = { ...example, ...value, version: 1 };
  if (value?.version !== 1) invalid('version');
  function check(obj: Record<string, unknown>, model: Record<string, unknown>) {
    if (!obj || typeof obj !== 'object' || Object.keys(obj).length !== Object.keys(model).length) invalid();
    for (const [key, sample] of Object.entries(model)) {
      const v = obj[key];
      if (!Object.hasOwn(obj, key) || typeof v !== typeof sample) invalid(key);
      if (key === 'gifts') {
        if (!Array.isArray(v) || v.length !== 3) invalid(key);
        v.forEach((gift, i) => {
          if (!gift || typeof gift !== 'object' || Array.isArray(gift)) invalid(key);
          v[i] = { signature: '', order: 0, ...gift };
          check(v[i], example.gifts[i]);
        });
      } else if (typeof v === 'string') {
        if (
          v.length > (limits[key] ?? 32) ||
          /[\u0000-\u0009\u000b-\u001f\ud800-\udfff]/u.test(v) ||
          v.split('\n').length > (key === 'body' ? 12 : key === 'ending' ? 5 : 1) ||
          (choices[key] && !choices[key].includes(v)) ||
          (key === 'id' && v !== sample) ||
          (key === 'color' && !/^#[0-9a-f]{6}$/i.test(v)) ||
          (['pet', 'title', 'name'].includes(key) && !v.trim())
        )
          invalid(key);
        if (
          key === 'date' &&
          v &&
          (!/^\d{4}-\d\d-\d\d$/.test(v) ||
            !Number.isFinite(Date.parse(v)) ||
            new Date(v).toISOString().slice(0, 10) !== v)
        )
          invalid(key);
      } else if (
        typeof v === 'number' &&
        (!Number.isFinite(v) || v < 0 || (key === 'order' ? !Number.isInteger(v) || v > 3 : v > 1))
      )
        invalid(key);
    }
  }
  check(value, example);
  return value;
}
export const defaults = parseCard(JSON.stringify(example));
