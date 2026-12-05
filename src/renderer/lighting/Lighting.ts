import {
  Box3, DirectionalLight, Group, HemisphereLight, PointLight, Vector3, type ColorRepresentation, type Scene,
} from 'three';
import type { Settings } from '../../settings/SettingsManager';
import type { FoliageLighting } from '../materials/FoliageMaterial';
import type { Renderer } from '../Renderer';
import { lightingPresets } from './LightingPreset';

export interface PracticalLightOptions {
  name: string;
  position: readonly [number, number, number];
  color: ColorRepresentation;
  intensity: number;
  distance: number;
}

export class Lighting {
  readonly group = new Group();
  readonly fill = new HemisphereLight();
  readonly moon = new DirectionalLight();
  readonly key = new DirectionalLight();
  readonly rim = new DirectionalLight();
  readonly practical: PointLight;
  private settings?: Readonly<Settings>;
  private bounds: Box3;
  private foliage?: FoliageLighting;
  private readonly target = new Vector3();
  private readonly moonRay = new Vector3();
  private worldMoon?: Vector3;
  private readonly rimRay = new Vector3();
  private shadowUpdates = 0;

  constructor(private readonly renderer: Renderer, private readonly scene: Scene, bounds?: Box3, lab = false) {
    this.bounds = bounds?.clone() ?? new Box3(new Vector3(-1.65, 0, -1.65), new Vector3(1.65, 4.5, 1.65));
    this.group.name = 'Winter lighting rig';
    this.fill.name = 'Sky and snow fill';
    this.moon.name = 'Moon';
    this.key.name = 'Key';
    this.rim.name = 'Rim';
    const shadow = this.moon.shadow;
    shadow.autoUpdate = false;
    shadow.bias = -0.00014;
    shadow.normalBias = 0.009;
    shadow.radius = 1.7;
    shadow.intensity = 0.84;
    this.practical = this.addPractical({
      name: 'Warm practical', color: '#ffb37b', intensity: 0, distance: lab ? 8 : 13,
      position: lab ? [-1.5, 1.65, 2.25] : [3.3, 2.7, 3.25],
    });
    this.group.add(this.fill, this.moon, this.moon.target, this.key, this.key.target, this.rim, this.rim.target);
    this.scene.add(this.group);
    this.fit();
  }

  /** Practical lights are unshadowed by default. The caller owns subsequent parameter updates. */
  addPractical(options: PracticalLightOptions) {
    const light = new PointLight(options.color, options.intensity, options.distance);
    light.name = options.name;
    light.position.fromArray(options.position);
    this.group.add(light);
    return light;
  }

  useFoliage(foliage: FoliageLighting) { this.foliage = foliage; }

  sampleFilm(warmth = 1, moon = 1, giftGlow = 0) {
    if (!this.settings) return;
    const style = lightingPresets[this.settings.lightingPreset];
    this.practical.intensity = style.practicalIntensity * warmth + giftGlow;
    this.moon.intensity = style.moonIntensity * moon;
    this.fill.intensity = style.fillIntensity * (.8 + .2 * warmth);
    this.updateFoliage();
  }

  configure(settings: Readonly<Settings>, preset: { shadow: boolean; shadowSize: number }) {
    const style = lightingPresets[settings.lightingPreset];
    const changed = this.settings?.lightingPreset !== settings.lightingPreset;
    this.settings = settings;
    this.fill.color.set(style.fill);
    this.fill.groundColor.set(style.bounce);
    this.fill.intensity = style.fillIntensity;
    this.key.color.set(style.key);
    this.key.intensity = settings.keyIntensity * style.keyScale;
    this.moon.color.set(style.moon);
    this.moon.intensity = style.moonIntensity;
    this.rim.color.set(style.rim);
    this.rim.intensity = style.rimIntensity;
    this.practical.color.set(style.practical);
    this.practical.intensity = style.practicalIntensity;
    this.scene.environmentIntensity = settings.environmentIntensity * (style.environment === 'room' ? 0.65 : 0.92);
    this.scene.environment = this.renderer.environment.get(style.environment);
    const enabled = preset.shadow && settings.shadows;
    const { maxTextureSize, maxRenderbufferSize } = this.renderer.capabilities;
    const size = Math.min(preset.shadowSize, maxTextureSize, maxRenderbufferSize);
    const { shadow } = this.moon;
    if (shadow.mapSize.x !== size || (!enabled && shadow.map)) {
      shadow.dispose();
      shadow.map = shadow.mapPass = null;
      shadow.mapSize.set(size, size);
    }
    if (changed) this.fit();
    if (enabled && (!this.moon.castShadow || !shadow.map)) this.invalidateShadows();
    this.moon.castShadow = enabled;
    this.updateFoliage();
  }

  setMoonDirection(direction?: Vector3) {
    if ((!direction && !this.worldMoon) || (direction && this.worldMoon?.equals(direction))) return;
    this.worldMoon = direction;
    this.fit();
  }

  fit(bounds = this.bounds) {
    this.bounds.copy(bounds);
    const center = bounds.getCenter(this.target);
    const size = bounds.getSize(new Vector3());
    const span = Math.max(size.y * 0.76, Math.hypot(size.x, size.z) * 0.68, 0.7);
    const scale = Math.max(0.35, size.y / 4.5);
    const style = lightingPresets[this.settings?.lightingPreset ?? 'Winter Night'];
    this.moon.position.fromArray(style.moonPosition);
    if (this.worldMoon) {
      const distance = this.moon.position.length();
      this.moon.position.copy(this.worldMoon).multiplyScalar(distance);
    }
    this.moon.position.multiplyScalar(scale).add(center);
    this.key.position.set(-4.6, 3.7, 5.6).multiplyScalar(scale).add(center);
    this.rim.position.set(-3.8, 1.65, -3.4).multiplyScalar(scale).add(center);
    for (const light of [this.moon, this.key, this.rim]) light.target.position.copy(center);
    this.moonRay.subVectors(this.moon.position, center).normalize();
    this.rimRay.subVectors(this.rim.position, center).normalize();
    const { camera } = this.moon.shadow;
    Object.assign(camera, { left: -span, right: span, top: span, bottom: -span,
      near: 0.15 * scale, far: this.moon.position.distanceTo(center) + span * 1.85 });
    camera.updateProjectionMatrix();
    this.moon.shadow.normalBias = 0.008 * scale;
    this.updateFoliage();
    this.invalidateShadows();
  }

  invalidateShadows() { this.moon.shadow.needsUpdate = true; }

  /** Observe actual Three shadow submissions instead of counting invalidation requests. */
  diagnostics() {
    return {
      preset: this.settings?.lightingPreset, environment: this.scene.environment?.name,
      shadows: this.moon.castShadow, shadowDirty: this.moon.shadow.needsUpdate, shadowUpdates: this.shadowUpdates,
      shadowSize: this.moon.castShadow ? this.moon.shadow.mapSize.x : 0,
    };
  }

  updateShadowCount() {
    if (this.moon.castShadow && this.moon.shadow.needsUpdate) this.shadowUpdates++;
  }

  releaseGraphics() {
    this.scene.environment = null;
    const { shadow } = this.moon;
    shadow.dispose();
    shadow.map = shadow.mapPass = null;
    this.invalidateShadows();
  }

  dispose() {
    this.releaseGraphics();
    this.group.removeFromParent();
    this.group.clear();
  }

  private updateFoliage() {
    if (!this.foliage || !this.settings) return;
    this.foliage.strength.value = Number(this.settings.foliageTransmission);
    this.foliage.moon.value.copy(this.moonRay);
    this.foliage.moonColor.value.copy(this.moon.color).multiplyScalar(this.moon.intensity * 0.51);
    this.foliage.rim.value.copy(this.rimRay);
    this.foliage.rimColor.value.copy(this.rim.color).multiplyScalar(this.rim.intensity * 0.75);
  }
}
