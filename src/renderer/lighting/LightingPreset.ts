export type LightingPreset = keyof typeof lightingPresets;

export const lightingPresets = {
  'Winter Night': {
    sky: '#2c3d56', zenith: '#081227', fill: '#d5e4f1', bounce: '#aba7a5', fillIntensity: 1.19,
    moon: '#c3dcff', moonIntensity: 1.58, moonPosition: [3.8, 7.1, -4.7],
    key: '#ffe1bd', keyScale: 0.91, rim: '#b2d4ff', rimIntensity: 0.64,
    practical: '#ffb376', practicalIntensity: 30, environment: 'winter',
    grade: { balance: [1.025, 1.012, 1.016], contrast: 1.055, saturation: 0.95, cool: 0.052, warm: 0.06 },
  },
  'Golden Christmas': {
    sky: '#354256', zenith: '#14192b', fill: '#ded7e7', bounce: '#b6a399', fillIntensity: 1.09,
    moon: '#cedfff', moonIntensity: 0.94, moonPosition: [3.8, 7.1, -4.7],
    key: '#ffd2a2', keyScale: 0.99, rim: '#ffd1a1', rimIntensity: 0.61,
    practical: '#ffad5d', practicalIntensity: 43, environment: 'winter',
    grade: { balance: [1.07, 1.01, 0.945], contrast: 1.06, saturation: 1.04, cool: 0.035, warm: 0.09 },
  },
  'Moonlit Forest': {
    sky: '#2a3c58', zenith: '#081328', fill: '#a8c9f5', bounce: '#757b9b', fillIntensity: 0.78,
    moon: '#b2d5ff', moonIntensity: 2.05, moonPosition: [-3.8, 7.1, -4.7],
    key: '#dfecff', keyScale: 0.43, rim: '#b1cef5', rimIntensity: 0.55,
    practical: '#ffd39e', practicalIntensity: 5, environment: 'winter',
    grade: { balance: [0.965, 1.02, 1.075], contrast: 1.11, saturation: 0.88, cool: 0.095, warm: 0.025 },
  },
  'Neutral Material Review': {
    sky: '#535861', zenith: '#252930', fill: '#f3f4f6', bounce: '#999997', fillIntensity: 1.14,
    moon: '#f0f2f5', moonIntensity: 0.72, moonPosition: [3.8, 7.1, -4.7],
    key: '#fff9f1', keyScale: 0.94, rim: '#ffffff', rimIntensity: 0.41,
    practical: '#ffffff', practicalIntensity: 0, environment: 'room',
    grade: { balance: [1, 1, 1], contrast: 1, saturation: 1, cool: 0, warm: 0 },
  },
} as const;
