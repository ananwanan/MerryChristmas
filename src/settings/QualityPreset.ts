export const qualityPresets = {
  Low:    { renderScale: 0.75, maxPixelRatio: 1,   hdr: false, bloom: false, bloomScale: 0.5,  shadow: false, shadowSize: 512,  samples: 0 },
  Medium: { renderScale: 1,    maxPixelRatio: 1.5, hdr: true,  bloom: true,  bloomScale: 0.5,  shadow: true,  shadowSize: 1024, samples: 0 },
  High:   { renderScale: 1,    maxPixelRatio: 2,   hdr: true,  bloom: true,  bloomScale: 0.65, shadow: true,  shadowSize: 2048, samples: 4 },
  Ultra:  { renderScale: 1,    maxPixelRatio: 2,   hdr: true,  bloom: true,  bloomScale: 1,    shadow: true,  shadowSize: 4096, samples: 8 },
} satisfies Record<string, {
  renderScale: number; maxPixelRatio: number; hdr: boolean; bloom: boolean;
  bloomScale: number; shadow: boolean; shadowSize: number; samples: number;
}>;

export type Quality = keyof typeof qualityPresets;
export type QualityPreset = (typeof qualityPresets)[Quality];
