import {
  BackSide, Color, Float32BufferAttribute, MathUtils, Mesh, PlaneGeometry, SphereGeometry, type Scene,
} from 'three';
import { lightingPresets, type LightingPreset } from '../../renderer/lighting/LightingPreset';
import type { MaterialLibrary } from '../../renderer/materials/MaterialLibrary';
import { snowMaterial } from '../../renderer/materials/SnowMaterial';
import type { ResourceManager } from '../../resources/ResourceManager';

/** Retains the M4 reference surface for tree material and particle captures. */
export class TreeBackdrop {
  readonly ground;
  readonly sky;
  private style?: LightingPreset;

  constructor(owner: ResourceManager, surfaces: MaterialLibrary, private readonly scene: Scene) {
    const geometry = owner.own(new PlaneGeometry(96, 96, 148, 148));
    geometry.rotateX(-Math.PI / 2);
    const position = geometry.getAttribute('position'), uv = geometry.getAttribute('uv');
    const colors = new Float32Array(position.count * 3);
    const base = new Color('#7186a0'), pool = new Color('#a1b4c7'), color = new Color();
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), z = position.getZ(i);
      const distance = Math.hypot(x, z);
      const noise = Math.sin(x * 1.41 + z * 0.42) * Math.cos(z * 1.58 - x * 0.36);
      const rolling = Math.cos(x * 0.46 - z * 0.20) * Math.sin(z * 0.49 + x * 0.27);
      const ground = -0.023 + (1 - Math.exp(-distance * 0.56)) * (noise * 0.028 + rolling * 0.09);
      position.setY(i, ground);
      uv.setXY(i, x * 1.16, z * 1.16);
      const illumination = Math.exp(-(x * x * 0.62 + z * z * 0.32) * 0.14);
      const contact = 0.18 * Math.exp(-distance * distance * 1.8) + 0.17 * Math.exp(-distance * distance * 0.26);
      color.copy(base).lerp(pool, illumination).multiplyScalar(1 - contact + noise * 0.065).toArray(colors, i * 3);
    }
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    this.ground = new Mesh(geometry, snowMaterial(surfaces, 'ground'));
    this.ground.receiveShadow = true;
    const sky = owner.own(new SphereGeometry(142, 32, 32));
    sky.setAttribute('color', new Float32BufferAttribute(new Float32Array(sky.getAttribute('position').count * 3), 3));
    this.sky = new Mesh(sky, surfaces.basic({ vertexColors: true, side: BackSide, fog: false, toneMapped: false, depthWrite: false }));
    scene.add(this.ground, this.sky);
  }

  configure(visible: boolean, style: LightingPreset) {
    this.ground.visible = this.sky.visible = visible;
    const preset = lightingPresets[style];
    (this.scene.background as Color).set(preset.sky);
    this.scene.fog!.color.set(preset.sky);
    if (this.style === style) return;
    this.style = style;
    const horizon = new Color(preset.sky), zenith = new Color(preset.zenith), color = new Color();
    const positions = this.sky.geometry.getAttribute('position'), colors = this.sky.geometry.getAttribute('color');
    for (let i = 0; i < positions.count; i++) {
      color.copy(horizon).lerp(zenith, MathUtils.smoothstep(positions.getY(i) / 142, -0.07, 0.63));
      colors.setXYZ(i, color.r, color.g, color.b);
    }
    colors.needsUpdate = true;
  }
}
