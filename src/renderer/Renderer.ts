import { ACESFilmicToneMapping, PCFShadowMap, SRGBColorSpace, WebGLRenderer } from 'three';
import { detectCapabilities, type RendererCapabilities } from './RendererCapabilities';
import { EnvironmentLighting } from './lighting/EnvironmentLighting';
import type { QualityPreset } from '../settings/QualityPreset';

export class Renderer {
  readonly gl: WebGL2RenderingContext;
  readonly three: WebGLRenderer;
  readonly environment: EnvironmentLighting;
  capabilities: RendererCapabilities;
  pixelRatio = 1;
  width = 1;
  height = 1;

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false });
    if (!gl) throw new Error('WebGL 2 is unavailable');
    this.gl = gl;
    this.capabilities = detectCapabilities(gl);
    // A remount may reuse a context whose previous renderer uploaded a flipped canvas texture.
    // Three initializes its empty 3D textures before setting unpack flags for its own uploads.
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    this.three = new WebGLRenderer({ canvas, context: gl });
    this.three.outputColorSpace = SRGBColorSpace;
    this.three.toneMapping = ACESFilmicToneMapping;
    this.three.shadowMap.type = PCFShadowMap;
    this.three.info.autoReset = false;
    this.environment = new EnvironmentLighting(this);
  }

  resize(width: number, height: number, preset: QualityPreset, exact = false) {
    const gl = this.gl;
    // The context can be lost between a layout notification and the loss event.
    const viewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array | null;
    if (!viewport) return;
    const [maxWidth, maxHeight] = viewport;
    const { maxTextureSize, maxRenderbufferSize } = this.capabilities;
    const limit = Math.min(maxTextureSize, maxRenderbufferSize);
    this.pixelRatio = Math.min(
      exact ? 1 : Math.min(window.devicePixelRatio, preset.maxPixelRatio) * preset.renderScale,
      Math.min(limit, maxWidth) / width, Math.min(limit, maxHeight) / height,
    );
    this.width = Math.max(1, Math.floor(width * this.pixelRatio));
    this.height = Math.max(1, Math.floor(height * this.pixelRatio));
    if (this.canvas.width !== this.width || this.canvas.height !== this.height) {
      // Keep Three's DPR at 1. Canvas and post targets both use physical pixels.
      this.three.setSize(this.width, this.height, false);
    }
  }

  restore() {
    this.capabilities = detectCapabilities(this.gl);
    this.three.resetState();
  }

  releaseGraphics() { this.environment.dispose(); }

  dispose() {
    this.releaseGraphics();
    this.three.dispose();
  }
}
