import { HalfFloatType, LinearSRGBColorSpace, Vector2, WebGLRenderTarget, type Camera, type Scene } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ResourceManager } from '../resources/ResourceManager';
import type { QualityPreset } from '../settings/QualityPreset';
import type { Settings } from '../settings/SettingsManager';
import type { Renderer } from './Renderer';

export class RenderPipeline {
  private post?: {
    owner: ResourceManager; composer: EffectComposer; scenePass: RenderPass;
    bloom: UnrealBloomPass; samples: number;
  };

  constructor(private readonly renderer: Renderer) {}

  get hdr() { return this.post !== undefined; }
  get bloomEnabled() { return this.post?.bloom.enabled ?? false; }
  get samples() { return this.post?.samples ?? Number(this.renderer.gl.getContextAttributes()?.antialias); }

  configure(settings: Readonly<Settings>, preset: QualityPreset, scene: Scene, camera: Camera) {
    const { three, capabilities } = this.renderer;
    three.toneMappingExposure = settings.exposure;
    three.shadowMap.enabled = preset.shadow && settings.shadows;
    if (!settings.postProcessing || !capabilities.hdr || !preset.hdr) {
      this.dispose();
      return;
    }

    // Prefer a validated sample count no greater than the preset budget.
    const samples = Math.max(0, ...capabilities.hdrSamples.filter((count) => count <= preset.samples));
    if (this.post?.samples !== samples) {
      const owner = new ResourceManager();
      try {
        const target = new WebGLRenderTarget(1, 1, {
          type: HalfFloatType, colorSpace: LinearSRGBColorSpace, samples,
        });
        let composer: EffectComposer;
        try { composer = owner.own(new EffectComposer(three, target)); }
        catch (error) { target.dispose(); throw error; }
        const scenePass = owner.own(new RenderPass(scene, camera));
        const bloom = owner.own(new UnrealBloomPass(new Vector2(2, 2), 0, 0, 1));
        composer.addPass(scenePass);
        composer.addPass(bloom);
        composer.addPass(owner.own(new OutputPass()));
        this.dispose();
        this.post = { owner, composer, scenePass, bloom, samples };
      } catch (error) {
        owner.dispose();
        throw error;
      }
    }
    const { scenePass, bloom } = this.post;
    scenePass.scene = scene;
    scenePass.camera = camera;
    bloom.enabled = preset.bloom && settings.bloom;
    bloom.threshold = settings.threshold;
    bloom.strength = settings.strength;
    bloom.radius = settings.radius;
    this.resize(preset);
  }

  resize(preset: QualityPreset) {
    if (!this.post) return;
    const { width, height } = this.renderer;
    this.post.composer.setSize(width, height);
    this.post.bloom.setSize(
      Math.max(2, Math.floor(width * preset.bloomScale)),
      Math.max(2, Math.floor(height * preset.bloomScale)),
    );
  }

  render(scene: Scene, camera: Camera, delta: number) {
    if (this.post) {
      this.post.scenePass.scene = scene;
      this.post.scenePass.camera = camera;
      this.post.composer.render(delta);
    } else this.renderer.three.render(scene, camera);
  }

  dispose() {
    const post = this.post;
    this.post = undefined;
    post?.owner.dispose();
  }
}
