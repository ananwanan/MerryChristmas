import { DepthTexture, HalfFloatType, LinearSRGBColorSpace, WebGLRenderTarget, type PerspectiveCamera, type Scene } from 'three';
import { ResourceManager } from '../resources/ResourceManager';
import type { QualityPreset } from '../settings/QualityPreset';
import type { Settings } from '../settings/SettingsManager';
import type { Renderer } from './Renderer';
import { AmbientOcclusionPass } from './postprocessing/AmbientOcclusionPass';
import { BloomPass } from './postprocessing/BloomPass';
import { ColorOutputPass } from './postprocessing/ColorOutputPass';
import { FocusDistance } from './postprocessing/DepthOfField';
import { FullScreenPass } from './postprocessing/FullScreenPass';

class HdrPipeline {
  readonly owner = new ResourceManager();
  readonly screen = this.owner.own(new FullScreenPass());
  readonly depth = new DepthTexture(1, 1);
  readonly source = this.owner.own(new WebGLRenderTarget(1, 1, {
    type: HalfFloatType, colorSpace: LinearSRGBColorSpace, depthTexture: this.depth,
  }));
  readonly output = this.owner.own(new ColorOutputPass());
  readonly ao = this.owner.own(new AmbientOcclusionPass());
  readonly bloom = this.owner.own(new BloomPass());
  validated = false;

  suspend() {
    this.validated = false;
    this.source.dispose();
    this.ao.target.dispose();
    this.bloom.releaseTargets();
    this.screen.dispose();
  }

  dispose() { this.owner.dispose(); }
}

export class RenderPipeline {
  private post?: HdrPipeline;
  private settings?: Readonly<Settings>;
  private preset?: QualityPreset;
  private active = false;
  private failed = false;
  private readonly focus = new FocusDistance();
  private readonly lens = { focus: 1, aperture: 0, blurPixels: 0, height: 1 };

  constructor(private readonly renderer: Renderer) {}

  get hdr() { return this.active; }
  get bloomEnabled() { return !!(this.active && this.preset?.bloom && this.settings?.bloom && this.settings.renderView === 'beauty'); }
  get aoEnabled() {
    return !!(this.active && this.preset?.aoSamples && this.settings &&
      (this.settings.renderView === 'ao' || (this.settings.ambientOcclusion && this.settings.renderView === 'beauty')));
  }
  get dofEnabled() {
    return !!(this.active && this.preset?.dofSamples && this.settings?.depthOfField && this.settings.renderView === 'beauty');
  }
  get aoSamples() {
    if (!this.aoEnabled || !this.preset) return 0;
    if (this.settings?.aoDetail === 'Low') return 6;
    if (this.settings?.aoDetail === 'High') return Math.max(this.preset.aoSamples, 8);
    return this.preset.aoSamples;
  }
  get focusDistance() { return this.focus.value; }
  get samples() { return this.active ? this.post!.source.samples : Number(this.renderer.gl.getContextAttributes()?.antialias); }
  get diagnostics() {
    return { hdr: this.hdr, bloom: this.bloomEnabled, ao: this.aoEnabled, dof: this.dofEnabled,
      samples: this.samples, aoSamples: this.aoSamples, focusDistance: this.focusDistance, fallback: this.failed };
  }

  configure(settings: Readonly<Settings>, preset: QualityPreset) {
    const { three, capabilities } = this.renderer;
    this.settings = settings;
    this.preset = preset;
    three.toneMappingExposure = settings.exposure;
    three.shadowMap.enabled = preset.shadow && settings.shadows;
    if (!settings.postProcessing || !preset.hdr || !capabilities.hdr) {
      if (this.active) this.post?.suspend();
      this.active = false;
      this.failed = false;
      this.focus.reset();
      return;
    }
    if (this.failed) return;
    try {
      const post = this.post ??= new HdrPipeline();
      this.active = true;
      const samples = settings.antialiasing ? Math.max(0, ...capabilities.hdrSamples.filter((n) => n <= preset.samples)) : 0;
      if (post.source.samples !== samples) {
        post.source.dispose();
        post.source.samples = samples;
        post.validated = false;
      }
      // Skip the depth resolve when only color effects need the multisampled source.
      post.source.resolveDepthBuffer = this.aoEnabled || this.dofEnabled || settings.renderView === 'depth';
      post.output.configure(settings);
      this.resize(preset);
    } catch (error) { this.fallback(error); }
  }

  resize(preset: QualityPreset) {
    if (!this.active || !this.post) return;
    const { width, height } = this.renderer;
    if (this.post.source.width !== width || this.post.source.height !== height) this.post.validated = false;
    this.post.source.setSize(width, height);
    this.post.ao.resize(width, height, this.aoScale(preset));
    this.post.bloom.resize(width, height, preset.bloomScale);
  }

  updateFocus(target: number, delta: number, cinematic = false) {
    if (!this.dofEnabled || !this.settings) return false;
    return this.focus.update(cinematic || this.settings.autoFocus ? target : this.settings.focusDistance, delta);
  }

  particleLens(focusScale: number) {
    const { lens, settings } = this;
    lens.focus = this.focus.value;
    lens.height = this.renderer.height;
    const dof = this.dofEnabled && settings;
    lens.aperture = dof ? settings.aperture * focusScale * (1 + 0.86 / lens.focus) : 0;
    lens.blurPixels = dof ? Math.min(4, settings.maxBlur * 0.23) * this.renderer.pixelRatio : 0;
    return lens;
  }

  resetFocus() { this.focus.reset(); }

  render(scene: Scene, camera: PerspectiveCamera, focusScale: number, displayPixelRatio: number, filmBloom = 1) {
    if (this.active && this.post && this.settings && this.preset) {
      const { three, gl } = this.renderer;
      const { source, depth, screen, ao, bloom, output } = this.post;
      const { settings, preset } = this;
      const oldTarget = three.getRenderTarget();
      try {
        three.setRenderTarget(source);
        if (!this.post.validated) {
          if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
            throw new Error('HDR scene framebuffer is incomplete');
          }
          this.post.validated = true;
        }
        three.render(scene, camera);
        if (this.aoEnabled) ao.render(three, screen, depth, camera, settings.aoRadius, this.aoSamples);
        if (this.bloomEnabled) bloom.render(three, screen, source.texture, settings);
        const input = output.inputs;
        input.sceneColor.value = source.texture;
        input.sceneDepth.value = depth;
        input.clipPlanes.value.set(camera.near, camera.far);
        input.occlusionTexture.value = this.aoEnabled ? ao.target.texture : null;
        input.aoSize.value.set(ao.target.width, ao.target.height);
        input.aoStrength.value = this.aoEnabled ? settings.aoStrength : 0;
        input.aoAvailable.value = this.aoEnabled;
        input.bloomTexture.value = this.bloomEnabled ? bloom.texture : null;
        input.bloomStrength.value = this.bloomEnabled ? settings.strength * filmBloom : 0;
        input.dofTaps.value = this.dofEnabled ? preset.dofSamples : 0;
        input.focusDistance.value = this.focus.value;
        input.aperture.value = settings.aperture * focusScale;
        const radius = settings.maxBlur * displayPixelRatio;
        input.maximumBlurUv.value.set(radius / source.width, radius / source.height);
        output.render(three, screen);
        return;
      } catch (error) {
        three.setRenderTarget(oldTarget);
        this.fallback(error);
      } finally { three.setRenderTarget(oldTarget); }
    }
    this.renderer.three.render(scene, camera);
  }

  dispose() {
    this.post?.dispose();
    this.post = undefined;
    this.active = false;
    this.focus.reset();
    this.failed = false;
  }

  private fallback(error: unknown) {
    this.dispose();
    this.failed = true;
    console.warn('HDR pipeline failed. Rendering directly.', error);
  }

  private aoScale(preset: QualityPreset) {
    if (this.settings?.aoDetail === 'Low') return Math.min(preset.aoScale, 0.33);
    if (this.settings?.aoDetail === 'High' && preset.aoScale) return Math.max(preset.aoScale, 0.5);
    return preset.aoScale;
  }
}
