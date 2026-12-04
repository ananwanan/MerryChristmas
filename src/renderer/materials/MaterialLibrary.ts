import {
  MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, ShaderMaterial,
  type MeshBasicMaterialParameters, type MeshPhysicalMaterialParameters,
  type MeshStandardMaterialParameters, type ShaderMaterialParameters,
} from 'three';
import type { ResourceManager } from '../../resources/ResourceManager';

export class MaterialLibrary {
  constructor(private readonly owner: ResourceManager) {}

  standard(params: MeshStandardMaterialParameters) {
    return this.owner.own(new MeshStandardMaterial(params));
  }

  physical(params: MeshPhysicalMaterialParameters) {
    return this.owner.own(new MeshPhysicalMaterial(params));
  }

  basic(params: MeshBasicMaterialParameters) {
    return this.owner.own(new MeshBasicMaterial(params));
  }

  shader(params: ShaderMaterialParameters) {
    return this.owner.own(new ShaderMaterial(params));
  }
}
