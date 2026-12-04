import { barkMaterial } from '../../renderer/materials/BarkMaterial';
import { FoliageLighting, foliageMaterial } from '../../renderer/materials/FoliageMaterial';
import { MaterialLibrary } from '../../renderer/materials/MaterialLibrary';
import { snowMaterial } from '../../renderer/materials/SnowMaterial';

export function createTreeMaterials(library: MaterialLibrary) {
  const foliage = new FoliageLighting();
  return {
    bark: barkMaterial(library),
    needles: [foliageMaterial(library, foliage, 0), foliageMaterial(library, foliage, 1), foliageMaterial(library, foliage, 2)] as const,
    foliage,
    snow: snowMaterial(library),
  };
}
