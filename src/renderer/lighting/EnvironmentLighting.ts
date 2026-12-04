import {
  Color, DataTexture, DataUtils, EquirectangularReflectionMapping, HalfFloatType, LinearFilter,
  LinearSRGBColorSpace, PMREMGenerator, RGBAFormat, Vector3, type Texture, type WebGLRenderTarget,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Renderer } from '../Renderer';

export type EnvironmentKind = 'winter' | 'room';

function winterRadiance() {
  const width = 256, height = 128;
  const bytes = new Uint16Array(width * height * 4);
  const air = new Color('#6d89aa').multiplyScalar(0.82);
  const sky = new Color('#6396d5').multiplyScalar(0.84);
  const snow = new Color('#758496').multiplyScalar(0.54);
  const moon = new Color('#cbe0ff').multiplyScalar(4.0);
  const window = new Color('#ffcc94').multiplyScalar(1.85);
  const moonDirection = new Vector3(0.44, 0.69, -0.55).normalize();
  const windowDirection = new Vector3(-0.72, 0.19, 0.52).normalize();
  const direction = new Vector3(), radiance = new Color();
  for (let y = 0; y < height; y++) {
    const elevation = ((y + 0.5) / height - 0.5) * Math.PI;
    const up = Math.sin(elevation), plane = Math.cos(elevation);
    for (let x = 0; x < width; x++) {
      const azimuth = ((x + 0.5) / width - 0.5) * Math.PI * 2;
      direction.set(plane * Math.cos(azimuth), up, plane * Math.sin(azimuth));
      radiance.copy(air).lerp(up >= 0 ? sky : snow, Math.sqrt(Math.abs(up)));
      const cold = Math.exp((direction.dot(moonDirection) - 1) * 26);
      // A broad warm reflection suggests bounced light outside the frame.
      const warm = Math.exp((direction.dot(windowDirection) - 1) * 15);
      const offset = (y * width + x) * 4;
      bytes[offset] = DataUtils.toHalfFloat(radiance.r + moon.r * cold + window.r * warm);
      bytes[offset + 1] = DataUtils.toHalfFloat(radiance.g + moon.g * cold + window.g * warm);
      bytes[offset + 2] = DataUtils.toHalfFloat(radiance.b + moon.b * cold + window.b * warm);
      bytes[offset + 3] = DataUtils.toHalfFloat(1);
    }
  }
  const texture = new DataTexture(bytes, width, height, RGBAFormat, HalfFloatType);
  texture.mapping = EquirectangularReflectionMapping;
  texture.colorSpace = LinearSRGBColorSpace;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export class EnvironmentLighting {
  private readonly targets = new Map<EnvironmentKind, WebGLRenderTarget | null>();
  private winterFallback = false;

  constructor(private readonly renderer: Renderer) {}

  get(kind: EnvironmentKind): Texture | null {
    if (!this.renderer.capabilities.hdr) return null;
    if (kind === 'winter' && this.winterFallback) return this.get('room');
    if (this.targets.has(kind)) return this.targets.get(kind)?.texture ?? null;
    const generator = new PMREMGenerator(this.renderer.three);
    let target: WebGLRenderTarget | null = null;
    try {
      if (kind === 'winter') {
        const texture = winterRadiance();
        try { target = generator.fromEquirectangular(texture); }
        finally { texture.dispose(); }
      } else {
        const room = new RoomEnvironment();
        try { target = generator.fromScene(room, 0.045, 0.1, 80, { size: 128 }); }
        finally { room.dispose(); }
      }
    } catch (error) {
      console.warn('Environment prefilter failed for ' + kind, error);
      if (kind === 'winter') this.winterFallback = true;
    } finally { generator.dispose(); }
    if (kind === 'winter' && this.winterFallback) return this.get('room');
    if (target) target.texture.name = kind === 'winter' ? 'Winter sky PMREM' : 'Room PMREM';
    this.targets.set(kind, target);
    return target?.texture ?? null;
  }

  dispose() {
    for (const target of this.targets.values()) target?.dispose();
    this.targets.clear();
    this.winterFallback = false;
  }
}
