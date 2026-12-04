import { ShaderMaterial, Vector2, type DepthTexture, type PerspectiveCamera, type WebGLRenderer } from 'three';
import { colorTarget, depthFunctions, screenVertex, uniforms, type FullScreenPass } from './FullScreenPass';

export class AmbientOcclusionPass {
  readonly target = colorTarget('Reduced AO and view depth');
  private readonly values = uniforms({
    sceneDepth: null as DepthTexture | null, clipPlanes: new Vector2(), projectionScale: new Vector2(),
    sourcePixel: new Vector2(), aoRadius: 0.28, tapCount: 8,
  });
  private readonly material = new ShaderMaterial({
    name: 'View-space contact occlusion', uniforms: this.values, vertexShader: screenVertex,
    depthTest: false, depthWrite: false, toneMapped: false,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform vec2 projectionScale;
      uniform vec2 sourcePixel;
      uniform float aoRadius;
      uniform int tapCount;
      ${depthFunctions}
      vec3 viewPoint(vec2 uv, float z) {
        return vec3((uv * 2.0 - 1.0) * z / projectionScale, -z);
      }
      void main() {
        float depth = depthAt(vUv);
        if (depth > clipPlanes.y * 0.985) {
          gl_FragColor = vec4(1.0, depth, 0.0, 1.0);
          return;
        }
        vec3 center = viewPoint(vUv, depth);
        vec2 dx = vec2(sourcePixel.x * 1.5, 0.0);
        vec2 dy = vec2(0.0, sourcePixel.y * 1.5);
        float left = depthAt(vUv - dx), right = depthAt(vUv + dx);
        float down = depthAt(vUv - dy), up = depthAt(vUv + dy);
        vec3 x = abs(left-depth) < abs(right-depth) ? center - viewPoint(vUv-dx,left) : viewPoint(vUv+dx,right) - center;
        vec3 y = abs(down-depth) < abs(up-depth) ? center - viewPoint(vUv-dy,down) : viewPoint(vUv+dy,up) - center;
        vec3 n = normalize(cross(x, y) + vec3(0.0, 0.0, 1e-10));
        // Stable screen-space spiral with a metric view-space radius.
        float radius = min(aoRadius, depth * 0.21 + 0.018);
        vec2 radiusUv = min(vec2(0.17), projectionScale * radius / (2.0 * depth));
        float occlusion = 0.0;
        for (int i = 0; i < 12; i++) {
          if (i >= tapCount) break;
          float iTap = float(i) + 0.5;
          float theta = iTap * 2.39996323;
          float ring = 0.20 + 0.80 * sqrt(iTap / float(tapCount));
          vec2 uv = vUv + vec2(cos(theta), sin(theta)) * ring * radiusUv;
          if (offscreen(uv)) continue;
          float sampled = depthAt(uv);
          vec3 ray = viewPoint(uv, sampled) - center;
          float d = max(length(ray), 0.0001);
          float horizon = max(0.0, dot(n, ray) / d - 0.14);
          occlusion += horizon * (1.0 - smoothstep(radius * 0.28, radius, d));
        }
        float edges = smoothstep(0.0, 0.035, min(min(vUv.x, vUv.y), min(1.0-vUv.x, 1.0-vUv.y)));
        gl_FragColor = vec4(1.0 - edges * min(0.66, occlusion * 2.6 / float(tapCount)), depth, 0.0, 1.0);
      }
    `,
  });

  resize(width: number, height: number, scale: number) {
    this.target.setSize(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
    this.values.sourcePixel.value.set(1 / width, 1 / height);
  }

  render(renderer: WebGLRenderer, screen: FullScreenPass, depth: DepthTexture, camera: PerspectiveCamera, radius: number, samples: number) {
    const { sceneDepth, clipPlanes, projectionScale, aoRadius, tapCount } = this.values;
    sceneDepth.value = depth;
    clipPlanes.value.set(camera.near, camera.far);
    projectionScale.value.set(camera.projectionMatrix.elements[0], camera.projectionMatrix.elements[5]);
    aoRadius.value = radius;
    tapCount.value = samples;
    screen.render(renderer, this.material, this.target);
  }

  dispose() { this.target.dispose(); this.material.dispose(); }
}
