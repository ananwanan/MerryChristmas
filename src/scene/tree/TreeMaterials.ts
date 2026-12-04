import {
  DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace,
} from 'three';
import { MaterialLibrary } from '../../renderer/materials/MaterialLibrary';
import type { ResourceManager } from '../../resources/ResourceManager';
import { SeededRandom } from './SeededRandom';

export function createTreeMaterials(owner: ResourceManager) {
  const materials = new MaterialLibrary(owner);
  const { color, relief } = barkTextures(owner);
  const powder = snowRelief(owner);
  return {
    bark: materials.standard({ map: color, bumpMap: relief, bumpScale: 0.009, roughness: 0.89, vertexColors: true }),
    needles: materials.standard({ roughness: 0.61, metalness: 0, vertexColors: true, side: DoubleSide }),
    snow: materials.standard({ color: '#b8cfdf', roughness: 0.89, bumpMap: powder, bumpScale: 0.0026, vertexColors: true }),
  };
}

function snowRelief(owner: ResourceManager) {
  const size = 64;
  const bytes = new Uint8Array(size * size * 4);
  const rng = new SeededRandom(73);
  for (let i = 0; i < size * size; i++) {
    const point = Math.round(rng.range(71, 202));
    bytes.set([point, point, point, 255], i * 4);
  }
  const texture = owner.own(new DataTexture(bytes, size, size));
  configureTexture(texture);
  return texture;
}

function configureTexture(texture: DataTexture) {
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
}

function barkTextures(owner: ResourceManager) {
  const width = 256, height = 256;
  const colorBytes = new Uint8Array(width * height * 4);
  const heightBytes = new Uint8Array(width * height * 4);
  const random = new SeededRandom(74233);
  const channels = Array.from({ length: 31 }, () => random.range(0.12, 1));
  const shades = Array.from({ length: 12 }, () => random.range(0.1, 0.9));
  const tau = Math.PI * 2;
  for (let y = 0; y < height; y++) {
    const v = y / height * tau;
    for (let x = 0; x < width; x++) {
      const u = x / width * tau;
      const ridge = u + 0.020 * Math.sin(v * 2 + u * 5) + 0.017 * Math.sin(v + u * 11);
      const distance = ridge * 31 / tau;
      const channel = Math.floor(distance);
      const fraction = distance - channel;
      const vein = (0.5 + 0.5 * Math.cos(fraction * tau)) ** 6 * channels[(channel + 31) % 31];
      const spot = (0.5 + 0.5 * Math.sin(u * 17 - v * 4 + Math.sin(v * 3 + u * 7))) *
        (0.5 + 0.5 * Math.cos(u * 13 + v * 3));
      const fine = random.centered() * 0.14 + Math.sin(v * 19 + u * 62) * 0.032;
      const shade = shades[Math.floor(x / width * shades.length)] * 0.17 + spot * 0.19;
      const grain = 0.65 - vein * 0.40 + shade + fine;
      const offset = (y * width + x) * 4;
      colorBytes.set([54 + grain * 63, 35 + grain * 58, 24 + grain * 53, 255], offset);
      const bump = Math.max(0, Math.min(255, Math.round((grain + 0.05) * 225)));
      heightBytes.set([bump, bump, bump, 255], offset);
    }
  }
  const color = owner.own(new DataTexture(colorBytes, width, height));
  const relief = owner.own(new DataTexture(heightBytes, width, height));
  color.colorSpace = SRGBColorSpace;
  relief.colorSpace = NoColorSpace;
  for (const texture of [color, relief]) configureTexture(texture);
  return { color, relief };
}
