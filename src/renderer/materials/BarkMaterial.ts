import { MaterialLibrary } from './MaterialLibrary';
import { surfacePixels, tileNoise } from './ProceduralSurface';

export function barkPixels(seed: number, color: boolean, width = 256, height = 256) {
  const bend = tileNoise(seed, 5, 8);
  const plate = tileNoise(seed + 1, 15, 8);
  const fracture = tileNoise(seed + 2, 48, 21);
  const fiber = tileNoise(seed + 3, 101, 35);
  const moisture = tileNoise(seed + 4, 8, 9);
  return surfacePixels(width, height, (u, v) => {
    const curved = u + (bend(u, v) - 0.5) * 0.075;
    const grain = plate(curved, v) * 0.45 + fracture(curved, v) * 0.36 + fiber(curved, v) * 0.19;
    const ridge = 1 - Math.abs(Math.sin(Math.PI * (curved * 19 + plate(u, v) * 0.72))) ** 0.75;
    const collars = 1 - Math.abs(Math.sin(Math.PI * (v * 27 + bend(u, v) * 3.8 + curved * 12))) ** 0.43;
    const fissure = ridge ** 2 * (0.28 + 0.72 * fracture(u, v)) + collars ** 3 * fracture(u, v) * 0.39;
    const wet = moisture(u, v) ** 2 * (1 - grain);
    const relief = 0.19 + grain * 0.78 - fissure * 0.48;
    const value = relief - wet * 0.22;
    return color ? [42 + 136 * value, 28 + 112 * value, 19 + 92 * value]
      : [255 * relief, 255 * (0.92 - wet * 0.49 + fissure * 0.05), 0];
  });
}

export function barkMaterial(library: MaterialLibrary) {
  const seed = 74233;
  const map = library.proceduralTexture('fir-bark-color/' + seed, 256, 256, true, () => barkPixels(seed, true));
  const surface = library.proceduralTexture('fir-bark-surface/' + seed, 256, 256, false, () => barkPixels(seed, false));
  return library.standard({
    map, bumpMap: surface, bumpScale: 0.010, roughnessMap: surface, roughness: 1, vertexColors: true,
  }, 'fir-bark');
}
