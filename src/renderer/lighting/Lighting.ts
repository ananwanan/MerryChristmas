import {
  DirectionalLight, HemisphereLight, PointLight, SpotLight, Group,
  PMREMGenerator, type Scene, type WebGLRenderTarget,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Renderer } from '../Renderer';
import type { QualityPreset } from '../../settings/QualityPreset';

export class Lighting {
  readonly group = new Group();
  readonly ambient = new HemisphereLight('#9cbcff', '#45416c', 0.9);
  readonly key = new DirectionalLight('#fff0d5', 2.15);
  readonly rim = new SpotLight('#8eb9ff', 53, 22, 0.65, 0.75);
  readonly practical = new PointLight('#ff993b', 5, 6);
  private environment?: WebGLRenderTarget;

  constructor(private readonly renderer: Renderer, private readonly scene: Scene) {
    this.key.position.set(-3.5, 6, 3.5);
    this.key.target.position.set(0, 0.7, 0);
    this.rim.position.set(2.5, 5, -3.8);
    this.practical.position.set(-1, 1.15, 1.3);
    Object.assign(this.key.shadow.camera, { left: -3.6, right: 3.6, top: 3.6, bottom: -3.6, near: 0.2, far: 16 });
    this.key.shadow.camera.updateProjectionMatrix();
    this.key.shadow.bias = -0.00015;
    this.key.shadow.normalBias = 0.025;
    this.key.shadow.radius = 2;
    this.group.add(this.ambient, this.key, this.key.target, this.rim, this.rim.target, this.practical);
    scene.add(this.group);
    scene.environmentIntensity = 0.22;
  }

  configure(preset: QualityPreset, keyIntensity: number, shadows = true) {
    this.key.intensity = keyIntensity;
    const enabled = preset.shadow && shadows;
    this.key.castShadow = enabled;
    const { maxTextureSize, maxRenderbufferSize } = this.renderer.capabilities;
    const size = Math.min(preset.shadowSize, maxTextureSize, maxRenderbufferSize);
    const shadow = this.key.shadow;
    if (shadow.mapSize.x !== size || !enabled) {
      shadow.map?.dispose();
      shadow.map = null;
      shadow.mapSize.set(size, size);
    }
  }

  rebuildEnvironment() {
    this.scene.environment = null;
    this.environment?.dispose();
    this.environment = undefined;
    if (!this.renderer.capabilities.hdr) return;
    const generator = new PMREMGenerator(this.renderer.three);
    try {
      const room = new RoomEnvironment();
      try { this.environment = generator.fromScene(room, 0.045, 0.1, 80); }
      finally { room.dispose(); }
      this.scene.environment = this.environment.texture;
    } finally { generator.dispose(); }
  }

  releaseGraphics() {
    this.scene.environment = null;
    this.environment?.dispose();
    this.environment = undefined;
    const { shadow } = this.key;
    shadow.dispose();
    shadow.map = shadow.mapPass = null;
  }

  dispose() {
    this.releaseGraphics();
    this.group.removeFromParent();
  }
}
