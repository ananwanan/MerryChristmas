import type { ParticleBudget } from '../particles/ParticleData';

export interface TreeQuality {
  radialSegments: number;
  curveSegments: number;
  twigSegments: number;
  needleRings: number;
  needlesPerMeter: number;
  needleBudget: number;
  snowSegments: number;
  foliageShadows: boolean;
  lodDistance: number;
  farDensity: number;
}

export const qualityPresets = {
  Low:    { renderScale: 0.75, maxPixelRatio: 1,   hdr: false, bloom: false, bloomScale: 0.5,  shadow: false, shadowSize: 512,  samples: 0,
    aoScale: 0, aoSamples: 0, dofSamples: 0, foliageDetail: 0,
    environment: { terrainResolution: 104, forestBudget: 270, forestDistance: 58, forestNear: 0, forestMid: 30, cottageDetail: 0, auroraLayers: 0, stars: 330, smoke: 12 },
    decorations: { ornaments: 34, bulbs: 190, practicals: 0, segments: 12, detail: 1, texture: 128, particles: 12 },
    particles: { ribbon: 660, sparkles: 165, far: 950, mid: 620, near: 155, pathSamples: 129, detail: 0 },
    tree: { radialSegments: 5, curveSegments: 5, twigSegments: 1, needleRings: 1, needlesPerMeter: 65, needleBudget: 56000,
      snowSegments: 4, foliageShadows: false, lodDistance: 3.4, farDensity: 0.92 } },
  Medium: { renderScale: 1,    maxPixelRatio: 1.5, hdr: true,  bloom: true,  bloomScale: 0.5,  shadow: true,  shadowSize: 1024, samples: 2,
    aoScale: 0.33, aoSamples: 6, dofSamples: 0, foliageDetail: 1,
    environment: { terrainResolution: 140, forestBudget: 480, forestDistance: 82, forestNear: 18, forestMid: 39, cottageDetail: 1, auroraLayers: 1, stars: 650, smoke: 22 },
    decorations: { ornaments: 42, bulbs: 330, practicals: 1, segments: 16, detail: 1, texture: 128, particles: 22 },
    particles: { ribbon: 1250, sparkles: 365, far: 1750, mid: 1250, near: 275, pathSamples: 257, detail: 1 },
    tree: { radialSegments: 6, curveSegments: 7, twigSegments: 2, needleRings: 2, needlesPerMeter: 111, needleBudget: 110000,
      snowSegments: 5, foliageShadows: true, lodDistance: 4.5, farDensity: 0.89 } },
  High:   { renderScale: 1,    maxPixelRatio: 2,   hdr: true,  bloom: true,  bloomScale: 0.65, shadow: true,  shadowSize: 2048, samples: 4,
    aoScale: 0.5, aoSamples: 8, dofSamples: 12, foliageDetail: 2,
    environment: { terrainResolution: 188, forestBudget: 760, forestDistance: 105, forestNear: 23, forestMid: 49, cottageDetail: 2, auroraLayers: 2, stars: 1000, smoke: 34 },
    decorations: { ornaments: 112, bulbs: 500, practicals: 2, segments: 22, detail: 2, texture: 256, particles: 34 },
    particles: { ribbon: 2250, sparkles: 650, far: 3050, mid: 2200, near: 420, pathSamples: 513, detail: 2 },
    tree: { radialSegments: 8, curveSegments: 9, twigSegments: 3, needleRings: 3, needlesPerMeter: 204, needleBudget: 200000,
      snowSegments: 7, foliageShadows: true, lodDistance: 4.8, farDensity: 0.87 } },
  Ultra:  { renderScale: 1,    maxPixelRatio: 2,   hdr: true,  bloom: true,  bloomScale: 1,    shadow: true,  shadowSize: 4096, samples: 8,
    aoScale: 0.67, aoSamples: 12, dofSamples: 20, foliageDetail: 2,
    environment: { terrainResolution: 224, forestBudget: 1000, forestDistance: 125, forestNear: 31, forestMid: 58, cottageDetail: 2, auroraLayers: 3, stars: 1350, smoke: 48 },
    decorations: { ornaments: 160, bulbs: 660, practicals: 3, segments: 28, detail: 3, texture: 256, particles: 48 },
    particles: { ribbon: 3350, sparkles: 960, far: 4350, mid: 3300, near: 610, pathSamples: 513, detail: 3 },
    tree: { radialSegments: 10, curveSegments: 11, twigSegments: 4, needleRings: 4, needlesPerMeter: 295, needleBudget: 290000,
      snowSegments: 9, foliageShadows: true, lodDistance: 6.1, farDensity: 0.90 } },
} satisfies Record<string, {
  renderScale: number; maxPixelRatio: number; hdr: boolean; bloom: boolean;
  bloomScale: number; shadow: boolean; shadowSize: number; samples: number; tree: TreeQuality;
  environment: { terrainResolution: number; forestBudget: number; forestDistance: number; forestNear: number;
    forestMid: number; cottageDetail: number; auroraLayers: number; stars: number; smoke: number };
  decorations: { ornaments: number; bulbs: number; practicals: number; segments: number; detail: number; texture: number; particles: number };
  aoScale: number; aoSamples: number; dofSamples: number; foliageDetail: number; particles: ParticleBudget;
}>;

export type Quality = keyof typeof qualityPresets;
export type QualityPreset = (typeof qualityPresets)[Quality];
