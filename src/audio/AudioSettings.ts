export const buses = ['master', 'music', 'ambience', 'spatial', 'sfx', 'ui'] as const;
export type AudioBus = typeof buses[number];

export const audioDefaults = {
  audioEnabled: false, spatialAudioEnabled: true,
  masterVolume: .8, musicVolume: .72, ambienceVolume: .52, spatialVolume: .64, sfxVolume: .65, uiVolume: .33,
  masterMuted: false, musicMuted: false, ambienceMuted: false, spatialMuted: false, sfxMuted: false, uiMuted: true,
};

export type AudioSettings = typeof audioDefaults;

export function validateAudio(data: Record<string, unknown>): AudioSettings {
  const validated = { ...audioDefaults };
  for (const bus of buses) {
    const volume = `${bus}Volume` as const;
    const mute = `${bus}Muted` as const;
    const candidate = data[volume];
    if (typeof candidate === 'number' && Number.isFinite(candidate)) validated[volume] = Math.min(1, Math.max(0, candidate));
    if (typeof data[mute] === 'boolean') validated[mute] = data[mute];
  }
  if (typeof data.audioEnabled === 'boolean') validated.audioEnabled = data.audioEnabled;
  if (typeof data.spatialAudioEnabled === 'boolean') validated.spatialAudioEnabled = data.spatialAudioEnabled;
  return validated;
}
