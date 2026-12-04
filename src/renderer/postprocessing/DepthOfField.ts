import { MathUtils } from 'three';

export class FocusDistance {
  private distance?: number;

  get value() { return this.distance ?? 1; }

  update(target: number, delta: number) {
    if (delta > 0 && this.distance !== undefined && Math.abs(target - this.distance) < 0.0001) return false;
    if (this.distance === undefined || delta <= 0 || Math.abs(target - this.distance) < 0.003) {
      const changed = target !== this.distance;
      this.distance = target;
      return changed;
    }
    this.distance = MathUtils.damp(this.distance, target, 9, delta);
    return true;
  }

  reset() { this.distance = undefined; }
}

export const depthOfField = /* glsl */ `
  uniform int dofTaps;
  uniform float focusDistance;
  uniform float aperture;
  uniform vec2 maximumBlurUv;

  float cocAt(float depth) {
    return clamp((depth - focusDistance) / depth * aperture * (1.0 + 0.86 / focusDistance), -1.0, 1.0);
  }
  vec3 bokeh(vec2 uv, vec3 center, float depth, float coc) {
    float radius = abs(coc);
    if (radius < 0.035 || dofTaps == 0) return center;
    vec3 color = center;
    float weight = 1.0;
    for (int i = 0; i < 20; i++) {
      if (i >= dofTaps) break;
      float stepIndex = float(i) + 0.5;
      float angle = stepIndex * 2.39996323;
      float ring = sqrt(stepIndex / float(dofTaps));
      vec2 tap = uv + maximumBlurUv * radius * ring * vec2(cos(angle), sin(angle));
      if (offscreen(tap)) continue;
      float tapDepth = depthAt(tap);
      float tapCoc = cocAt(tapDepth);
      float same = 1.0 - smoothstep(0.06, 0.28, abs(tapDepth - depth) / max(0.10, depth));
      // A sharp foreground rejects distant samples. Blurred foreground may cover adjacent background.
      float front = step(tapDepth, depth) * smoothstep(radius * ring * 0.65, radius * ring + 0.17, -tapCoc);
      float reach = smoothstep(radius * ring * 0.53, radius * ring + 0.13, abs(tapCoc));
      float w = max(same * reach, front * 0.68);
      vec3 ray = texture2D(sceneColor, tap).rgb;
      w *= 1.0 + 0.20 * min(4.0, dot(ray, vec3(0.2126,0.7152,0.0722)));
      color += ray * w;
      weight += w;
    }
    return color / weight;
  }
`;
