import {
  Box3, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, FogExp2, Group, InstancedMesh, Object3D, Vector3,
  Mesh, Points, PointsMaterial, RingGeometry, Scene, SphereGeometry, TorusGeometry,
  type BufferGeometry as Geometry, type Material,
} from 'three';
import { Lighting } from '../../renderer/lighting/Lighting';
import { lightingPresets } from '../../renderer/lighting/LightingPreset';
import type { CameraProfile } from '../../camera/CameraManager';
import { MaterialLibrary } from '../../renderer/materials/MaterialLibrary';
import { barkMaterial } from '../../renderer/materials/BarkMaterial';
import { snowMaterial } from '../../renderer/materials/SnowMaterial';
import { FoliageLighting, foliageMaterial } from '../../renderer/materials/FoliageMaterial';
import type { Renderer } from '../../renderer/Renderer';
import { ResourceManager } from '../../resources/ResourceManager';
import { createStarGeometry } from '../foundation';
import type { SceneModule } from '../SceneManager';
import { qualityPresets } from '../../settings/QualityPreset';
import type { Settings } from '../../settings/SettingsManager';
import { createNeedleGeometry } from '../tree/NeedleGeometry';

const night = '#0d1729';
const cameraProfile: CameraProfile = {
  defaultPreset: 'default',
  presets: {
    default: {
      target: new Vector3(0, 1.37, 0), direction: new Vector3(0, 3.2, 10).normalize(),
      distance: (aspect) => Math.max(9.35, 8.8 / Math.max(0.4, aspect)),
    },
  },
  minDistance: 4.5, maxDistance: 24, minPolarAngle: 0.35,
  maxPolarAngle: Math.PI / 2 - 0.04, near: 0.1, far: 60,
};

function randomGenerator() {
  let seed = 20261204;
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export class ChristmasLab implements SceneModule {
  readonly id = 'lab';
  readonly scene = new Scene();
  readonly cameraProfile = cameraProfile;
  readonly bounds = new Box3(new Vector3(-2.59, -0.27, -2.59), new Vector3(2.59, 3.2, 2.59));
  readonly lighting: Lighting;
  private readonly owner = new ResourceManager();
  private readonly materials: MaterialLibrary;
  private readonly stillLife = new Group();
  private readonly star = new Group();
  private elapsed = -1;

  constructor(renderer: Renderer) {
    this.lighting = this.owner.own(new Lighting(renderer, this.scene, this.bounds, true));
    this.materials = new MaterialLibrary(this.owner, renderer.three.capabilities.getMaxAnisotropy());
  }

  initialize() {
    const owner = this.owner;
    this.scene.background = new Color(night);
    this.scene.fog = new FogExp2(night, 0.034);
    this.scene.add(this.stillLife);
    const materials = this.materials;
    const gold = materials.standard({ color: '#e0a34a', roughness: 0.48, metalness: 0.94 }, 'Brushed gold');
    const starGold = materials.standard({
      color: '#e5ab4f', roughness: 0.26, metalness: 0.67, emissive: '#e49632', emissiveIntensity: 0.19,
    });
    const silver = materials.standard({ color: '#d7e4ee', roughness: 0.12, metalness: 0.96 }, 'Polished silver');
    const red = materials.physical({ color: '#78152e', roughness: 0.25, metalness: 0.27, clearcoat: 0.9, clearcoatRoughness: 0.16 });
    const green = materials.standard({ color: '#13463e', roughness: 0.84 });
    const plinth = materials.standard({ color: '#202a3c', roughness: 0.43, metalness: 0.38 });
    const lamp = materials.standard({
      color: '#ffe4a6', emissive: '#ffd18a', emissiveIntensity: 5.2, roughness: 0.46,
    });
    const snow = snowMaterial(materials, 'swatch');
    const bark = barkMaterial(materials);

    const mesh = (geometry: Geometry, material: Material, x: number, y: number, z: number, shadow = true) => {
      const object = new Mesh(geometry, material);
      object.position.set(x, y, z);
      object.castShadow = shadow;
      object.receiveShadow = true;
      this.stillLife.add(object);
      return object;
    };

    const base = mesh(owner.own(new CylinderGeometry(2.58, 2.46, 0.24, 96)), plinth, 0, -0.15, 0);
    base.receiveShadow = false;
    mesh(owner.own(new CylinderGeometry(2.54, 2.58, 0.11, 96)), snow, 0, 0.015, 0);
    const inlay = mesh(owner.own(new TorusGeometry(2.515, 0.018, 8, 96)), gold, 0, -0.11, 0, false);
    inlay.rotation.x = Math.PI / 2;
    const raised = mesh(owner.own(new CylinderGeometry(0.56, 0.65, 0.38, 48)), green, 0.05, 0.25, -0.28);
    raised.rotation.y = 0.3;
    const seal = mesh(owner.own(new RingGeometry(0.49, 0.51, 48)), materials.basic({ color: '#b28b56' }), 0.05, 0.442, -0.28, false);
    seal.rotation.x = -Math.PI / 2;

    const starMesh = mesh(owner.own(createStarGeometry()), starGold, 0, 0, 0);
    this.star.add(starMesh);
    this.star.position.set(0.05, 2.34, -0.28);
    this.stillLife.add(this.star);

    const ball = owner.own(new SphereGeometry(1, 48, 32));
    const cap = owner.own(new CylinderGeometry(0.10, 0.115, 0.10, 16));
    const loop = owner.own(new TorusGeometry(0.063, 0.014, 8, 20));
    const ornaments = [
      { x: -1.14, z: 0.05, radius: 0.66, material: red, tilt: 0.27 },
      { x: 1.1, z: 0.04, radius: 0.60, material: gold, tilt: -0.28 },
      { x: 0.35, z: 1.15, radius: 0.39, material: silver, tilt: 0.34 },
      { x: -0.6, z: 1.22, radius: 0.28, material: green, tilt: -0.32 },
    ];
    for (const { x, z, radius, material, tilt } of ornaments) {
      const ornament = mesh(ball, material, x, radius + 0.065, z);
      ornament.scale.setScalar(radius);
      const joint = new Group();
      joint.position.copy(ornament.position);
      joint.rotation.z = tilt;
      joint.add(mesh(cap, gold, 0, radius + 0.025, 0), mesh(loop, gold, 0, radius + 0.115, 0));
      this.stillLife.add(joint);
    }

    const random = randomGenerator();
    const branch = mesh(owner.own(new CylinderGeometry(0.075, 0.105, 0.8, 20, 5)), bark, -1.53, 0.21, 0.98);
    branch.rotation.z = -1.37;
    branch.rotation.x = -0.42;
    branch.name = 'Fir bark swatch';
    const powder = mesh(ball, snow, 1.2, 0.15, 1.18);
    powder.name = 'Snow powder swatch';
    powder.scale.set(0.35, 0.14, 0.27);
    const foliage = new FoliageLighting();
    this.lighting.useFoliage(foliage);
    const pine = owner.own(new InstancedMesh(owner.own(createNeedleGeometry(3)), foliageMaterial(materials, foliage, 2), 65));
    pine.name = 'Fir needle swatch';
    pine.castShadow = pine.receiveShadow = true;
    const blade = new Object3D();
    const tint = new Color();
    for (let i = 0; i < pine.count; i++) {
      const t = i / pine.count;
      blade.position.set(-1.82 + t * 0.58, 0.23 + 0.09 * t, 0.93 - t * 0.10);
      blade.rotation.set((i % 2 ? -1 : 1) * (0.48 + random() * 0.92), 0, -0.56 + random() * 0.46);
      blade.scale.set(0.013, 0.15 + random() * 0.13, 0.22);
      blade.updateMatrix();
      pine.setMatrixAt(i, blade.matrix);
      tint.set('#4e7245').multiplyScalar(0.75 + random() * 0.38);
      pine.setColorAt(i, tint);
    }
    this.stillLife.add(pine);
    for (let index = 0; index < 17; index++) {
      const angle = 0.10 + index * 0.244;
      const radius = 1.86 + 0.20 * random();
      const light = mesh(ball, lamp, Math.cos(angle) * radius, 0.11, Math.sin(angle) * radius, false);
      light.scale.setScalar(0.031 + random() * 0.026);
    }

    const stars: number[] = [];
    for (let index = 0; index < 170; index++) {
      stars.push((random() - 0.5) * 29, (random() - 0.27) * 13, -6 - random() * 10);
    }
    const sky = owner.own(new BufferGeometry());
    sky.setAttribute('position', new Float32BufferAttribute(stars, 3));
    const pinpoints = owner.own(new PointsMaterial({
      color: '#99b2d2', size: 0.038, opacity: 0.74, transparent: true, depthWrite: false,
    }));
    this.scene.add(new Points(sky, pinpoints));
    this.update(0, 0);
  }

  update(_delta: number, elapsed: number) {
    if (this.elapsed !== elapsed) this.lighting.invalidateShadows();
    this.elapsed = elapsed;
    this.star.position.y = 2.29 + Math.sin(elapsed * 0.75) * 0.12;
    this.star.rotation.set(-0.12, -0.23 + 0.34 * Math.sin(elapsed * 0.43), -0.09 + 0.07 * Math.sin(elapsed * 0.61));
    this.lighting.updateShadowCount();
  }

  configure(settings: Readonly<Settings>) {
    const preset = qualityPresets[settings.quality];
    this.lighting.configure(settings, preset);
    this.materials.setView(settings.renderView);
    const style = lightingPresets[settings.lightingPreset];
    (this.scene.background as Color).set(style.zenith);
    this.scene.fog!.color.set(style.zenith);
  }

  releaseGraphics() { this.lighting.releaseGraphics(); }
  restore() { this.lighting.invalidateShadows(); }

  dispose() {
    this.scene.clear();
    this.owner.dispose();
  }

}
