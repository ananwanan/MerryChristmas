import {
  HalfFloatType, LinearSRGBColorSpace, Mesh, OrthographicCamera, PlaneGeometry, WebGLRenderTarget,
  type IUniform, type ShaderMaterial, type WebGLRenderer,
} from 'three';

export const screenVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const depthFunctions = /* glsl */ `
  uniform sampler2D sceneDepth;
  uniform vec2 clipPlanes;
  float depthAt(vec2 uv) {
    float z = texture2D(sceneDepth, uv).r;
    return clipPlanes.x * clipPlanes.y / mix(clipPlanes.y, clipPlanes.x, z);
  }
  bool offscreen(vec2 uv) {
    return any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)));
  }
`;

export function colorTarget(name: string) {
  const target = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType, colorSpace: LinearSRGBColorSpace, depthBuffer: false,
  });
  target.texture.name = name;
  return target;
}

export class FullScreenPass {
  private readonly geometry = new PlaneGeometry(2, 2);
  private readonly camera = new OrthographicCamera();
  private readonly mesh = new Mesh<PlaneGeometry, ShaderMaterial | ShaderMaterial[]>(this.geometry, []);

  constructor() { this.mesh.frustumCulled = false; }

  render(renderer: WebGLRenderer, material: ShaderMaterial, target: WebGLRenderTarget | null) {
    this.mesh.material = material;
    renderer.setRenderTarget(target);
    renderer.render(this.mesh, this.camera);
  }

  dispose() { this.geometry.dispose(); }
}

/** Retain value types when handing these records to Three's ShaderMaterial. */
export function uniforms<T extends Record<string, unknown>>(values: T) {
  return Object.fromEntries(Object.entries(values).map(([name, value]) => [name, { value }])) as {
    [K in keyof T]: IUniform<T[K]>
  };
}
