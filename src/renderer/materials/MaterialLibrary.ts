import {
  DataTexture, LinearFilter, LinearMipmapLinearFilter, LinearSRGBColorSpace,
  MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial,
  NoColorSpace, RepeatWrapping, ShaderMaterial, SRGBColorSpace,
  type MeshBasicMaterialParameters, type MeshPhysicalMaterialParameters,
  type MeshStandardMaterialParameters, type ShaderMaterialParameters,
} from 'three';
import type { ResourceManager } from '../../resources/ResourceManager';
import { materialView, type RenderView } from '../RenderView';

type PbrParameters = MeshPhysicalMaterialParameters;
type SurfaceShader = Parameters<MeshStandardMaterial['onBeforeCompile']>[0];
export interface SurfaceVariant {
  readonly key: string;
  extend(shader: SurfaceShader): void;
}

const unitFields = ['roughness', 'metalness', 'clearcoat', 'clearcoatRoughness', 'transmission', 'opacity'] as const;
const dataMaps = ['normalMap', 'bumpMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'clearcoatMap',
  'clearcoatNormalMap', 'clearcoatRoughnessMap', 'transmissionMap', 'thicknessMap'] as const;

export function validatePbr(params: PbrParameters) {
  for (const field of unitFields) {
    const value = params[field];
    if (value !== undefined && (!Number.isFinite(value) || value < 0 || value > 1)) {
      throw new RangeError(field + ' must be between 0 and 1');
    }
  }
  for (const field of ['envMapIntensity', 'emissiveIntensity', 'aoMapIntensity', 'thickness'] as const) {
    const value = params[field];
    if (value !== undefined && (!Number.isFinite(value) || value < 0)) {
      throw new RangeError(field + ' must be finite and nonnegative');
    }
  }
  if (params.ior !== undefined && (!Number.isFinite(params.ior) || params.ior < 1 || params.ior > 2.333)) {
    throw new RangeError('ior must be between 1 and 2.333');
  }
  for (const field of dataMaps) {
    const texture = params[field];
    if (texture && texture.colorSpace !== NoColorSpace) throw new TypeError(field + ' must use NoColorSpace');
  }
  for (const field of ['map', 'emissiveMap'] as const) {
    const texture = params[field];
    if (texture && texture.colorSpace !== SRGBColorSpace && texture.colorSpace !== LinearSRGBColorSpace) {
      throw new TypeError(field + ' must declare its color space');
    }
  }
}

export class MaterialLibrary {
  private readonly view = { value: 0 };
  private readonly materials = new Map<string, MeshStandardMaterial>();
  private readonly textures = new Map<string, DataTexture>();

  constructor(private readonly owner: ResourceManager, private readonly maxAnisotropy = 4) {}

  setView(view: RenderView) { this.view.value = materialView(view); }

  standard(params: MeshStandardMaterialParameters, key?: string, variant?: SurfaceVariant) {
    validatePbr(params);
    return this.surface('standard', key, () => new MeshStandardMaterial(params), variant);
  }

  physical(params: MeshPhysicalMaterialParameters, key?: string, variant?: SurfaceVariant) {
    validatePbr(params);
    return this.surface('physical', key, () => new MeshPhysicalMaterial(params), variant);
  }

  proceduralTexture(key: string, width: number, height: number, color: boolean, generate: () => Uint8Array) {
    const id = JSON.stringify([key, width, height, color]);
    const cached = this.textures.get(id);
    if (cached) return cached;
    const bytes = generate();
    if (bytes.length !== width * height * 4) throw new RangeError('Expected RGBA texture data');
    const texture = this.owner.own(new DataTexture(bytes, width, height));
    texture.name = key;
    texture.colorSpace = color ? SRGBColorSpace : NoColorSpace;
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.generateMipmaps = true;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.magFilter = LinearFilter;
    texture.anisotropy = Math.max(1, Math.min(4, this.maxAnisotropy));
    texture.needsUpdate = true;
    this.textures.set(id, texture);
    return texture;
  }

  basic(params: MeshBasicMaterialParameters) {
    return this.owner.own(new MeshBasicMaterial(params));
  }

  shader(params: ShaderMaterialParameters) {
    return this.owner.own(new ShaderMaterial(params));
  }

  private surface<T extends MeshStandardMaterial>(
    type: string, key: string | undefined, create: () => T, variant?: SurfaceVariant,
  ) {
    const id = key && JSON.stringify([type, key, variant?.key]);
    const existing = id ? this.materials.get(id) : undefined;
    if (existing) return existing as T;
    const material = this.owner.own(create());
    material.name = key ?? type;
    material.customProgramCacheKey = () => 'm3/surface/1/' + (variant?.key ?? 'pbr');
    material.onBeforeCompile = (shader) => {
      variant?.extend(shader);
      shader.uniforms.surfaceView = this.view;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>
          #include <shadowmask_pars_fragment>
          uniform int surfaceView;`)
        .replace('#include <opaque_fragment>', `
          if (surfaceView != 0) {
            vec3 diagnostic = diffuseColor.rgb;
            if (surfaceView == 2) diagnostic = 0.5 + 0.5 * transformNormalByInverseViewMatrix(normal, viewMatrix);
            if (surfaceView == 3) diagnostic = vec3(roughnessFactor);
            if (surfaceView == 4) diagnostic = vec3(getShadowMask());
            gl_FragColor = vec4(diagnostic, 1.0);
            #include <colorspace_fragment>
            return;
          }
          #include <opaque_fragment>`);
    };
    if (id) this.materials.set(id, material);
    return material;
  }
}
