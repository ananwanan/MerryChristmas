export const windPresets = { Calm: 0, Breeze: 0.55, Flurry: 1.55 } as const;

/** Horizontal velocity parameters in m/s. Shared by snow and crown emitters. */
export class WindField {
  readonly direction: [number, number] = [0.86, 0.510294];
  strength: number = windPresets.Breeze;

  configure(strength: number, direction?: readonly [number, number]) {
    this.strength = Number.isFinite(strength) ? Math.min(2, Math.max(0, strength)) : windPresets.Breeze;
    if (!direction) return;
    const length = Math.hypot(...direction);
    if (Number.isFinite(length) && length > 0) {
      this.direction[0] = direction[0] / length;
      this.direction[1] = direction[1] / length;
    }
  }
}

// Integral of a steady wind plus slow sinusoidal gusts, in world-space meters.
// Origin and seed change the gust phase. The extra harmonic adds small-scale drift.
export const windShader = /* glsl */ `
  uniform vec2 windDirection;
  uniform float windStrength;
  uniform float detail;
  vec2 windDisplacement(vec3 origin, float seconds, float seed, float response) {
    float phase = dot(origin, vec3(0.23, 0.14, -0.31)) + seed * 6.2831853;
    vec2 across = vec2(-windDirection.y, windDirection.x);
    float along = 0.34 * seconds + 0.58 * (sin(phase + seconds * 0.31) - sin(phase));
    float crosswind = 0.34 * (cos(phase + seconds * 0.43) - cos(phase));
    if (detail > 1.0) crosswind += 0.11 * (sin(2.1 * phase + seconds * 0.91) - sin(2.1 * phase));
    return (windDirection * along + across * crosswind) * windStrength * response;
  }
`;
