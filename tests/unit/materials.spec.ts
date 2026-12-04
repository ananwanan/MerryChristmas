import { expect, test } from '@playwright/test';
import { LinearMipmapLinearFilter, NoColorSpace, SRGBColorSpace } from 'three';
import { ResourceManager } from '../../src/resources/ResourceManager';
import { MaterialLibrary, validatePbr } from '../../src/renderer/materials/MaterialLibrary';
import { barkPixels } from '../../src/renderer/materials/BarkMaterial';
import { tileNoise } from '../../src/renderer/materials/ProceduralSurface';
import { validateSettings } from '../../src/settings/SettingsManager';

test('PBR parameters and texture roles are validated, shared and released once', () => {
  const owner = new ResourceManager();
  const library = new MaterialLibrary(owner, 2);
  const bytes = () => barkPixels(3, true, 16, 16);
  const albedo = library.proceduralTexture('bark', 16, 16, true, bytes);
  const packed = library.proceduralTexture('bark', 16, 16, false, () => barkPixels(3, false, 16, 16));
  expect(albedo.colorSpace).toBe(SRGBColorSpace);
  expect(packed.colorSpace).toBe(NoColorSpace);
  expect(packed).toMatchObject({ anisotropy: 2, minFilter: LinearMipmapLinearFilter, generateMipmaps: true });
  expect(library.proceduralTexture('bark', 16, 16, true, () => { throw new Error('cache missed'); })).toBe(albedo);
  expect(() => validatePbr({ map: packed })).toThrow('color space');
  expect(() => validatePbr({ normalMap: albedo })).toThrow('NoColorSpace');
  expect(() => validatePbr({ roughness: NaN })).toThrow('roughness');
  expect(() => validatePbr({ clearcoat: 1.1 })).toThrow('clearcoat');
  expect(() => validatePbr({ envMapIntensity: -1 })).toThrow('envMapIntensity');
  const params = { map: albedo, roughnessMap: packed, normalMap: packed, roughness: 0.5, metalness: 0.2 };
  const first = library.standard(params, 'bark');
  const physical = library.physical({ ...params, clearcoat: 0.7, transmission: 0.4 }, 'bark');
  expect(library.standard(params, 'bark')).toBe(first);
  expect(physical).toMatchObject({ transmission: 0.4, clearcoat: 0.7 });
  expect(physical).not.toBe(first);
  const before = first.customProgramCacheKey();
  library.setView('roughness');
  expect(first.customProgramCacheKey()).toBe(before);
  let released = 0;
  for (const object of [first, physical, albedo, packed]) object.addEventListener('dispose', () => released++);
  owner.dispose();
  owner.dispose();
  expect(released).toBe(4);
});

test('procedural samples repeat at tile boundaries and preserve their seed', () => {
  const noise = tileNoise(21, 9, 13);
  expect(noise(0.21, 0.6)).toBeCloseTo(noise(1.21, -0.4), 12);
  expect(noise(-0.0001, 0.3)).toBeCloseTo(noise(0.0001, 0.3), 4);
  const pixels = barkPixels(51, false, 32, 32);
  expect(pixels).toEqual(barkPixels(51, false, 32, 32));
  expect(pixels).not.toEqual(barkPixels(52, false, 32, 32));
});

test('version-one settings retain previous fields and clamp lens and AO controls', () => {
  expect(validateSettings({ version: 1, quality: 'Ultra', bloom: false, exposure: 1.25, focusDistance: 1000,
    aperture: -2, maxBlur: 80, aoRadius: 0, aoStrength: 2, renderView: 'invalid' })).toMatchObject({
    version: 1, quality: 'Ultra', bloom: false, exposure: 1.25, focusDistance: 100,
    aperture: 0, maxBlur: 22, aoRadius: 0.06, aoStrength: 1, renderView: 'beauty', lightingPreset: 'Winter Night',
  });
});
