import { MathUtils } from 'three';
import type { CrownStyle, TreeConfig } from './TreeConfig';

// Root of the live crown, then lower shoulder, mid-crown, upper crown and leader.
const envelope: Record<CrownStyle, readonly number[]> = {
  Classic: [0.90, 1, 0.94, 0.75, 0.53, 0.25, 0],
  Natural: [0.79, 1, 0.92, 0.70, 0.47, 0.21, 0],
  Slender: [0.63, 0.72, 0.67, 0.51, 0.34, 0.17, 0],
};

export const crownBase = 0.135;

export class CrownProfile {
  constructor(private readonly config: Readonly<TreeConfig>, private readonly phase: number) {}

  radius(height: number, angle: number) {
    const config = this.config;
    const t = MathUtils.clamp((height / config.height - crownBase) / (1 - crownBase), 0, 1);
    const points = envelope[config.crownProfile];
    const index = Math.min(points.length - 2, Math.floor(t * (points.length - 1)));
    const fraction = t * (points.length - 1) - index;
    const a = points[index], b = points[index + 1];
    const left = (b - points[Math.max(0, index - 1)]) / 2;
    const right = (points[Math.min(points.length - 1, index + 2)] - a) / 2;
    const smooth = MathUtils.lerp(a, b, fraction * fraction * (3 - 2 * fraction)) +
      fraction * (1 - fraction) * ((1 - fraction) * left - fraction * right);
    const sway = Math.sin(angle * 2 + t * 6 + this.phase) * 0.54 +
      Math.cos(angle * 3 - t * 8 - this.phase) * 0.29 + Math.sin(angle + this.phase) * 0.17;
    const tip = MathUtils.lerp(1, 0.60 + config.topShape * 0.69, MathUtils.smoothstep(t, 0.75, 1));
    return Math.max(0, smooth) * config.crownWidth * 0.5 * tip * (1 + sway * config.asymmetry);
  }
}
