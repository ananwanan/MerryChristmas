import { windShader } from './WindField';

const common = /* glsl */ `
  const float TAU = 6.283185307;
  attribute vec4 phase;
  attribute vec4 shape;
  uniform float time;
  uniform float scale;
  uniform float lensFocus;
  uniform float lensAperture;
  uniform float lensBlur;
  uniform float bufferHeight;
  varying vec2 sprite;
  varying vec3 tint;
  varying float opacity;
  varying float crystal;
  varying float softness;
  varying float viewDepth;
  varying float tail;
  float fadeCycle(float age, float enter, float leave) {
    return smoothstep(0.0, enter, age) * (1.0 - smoothstep(leave, 1.0, age));
  }
  mat2 rotation(float angle) {
    float c = cos(angle), s = sin(angle);
    return mat2(c, s, -s, c);
  }
  void billboard(vec3 center, vec2 dimensions, mat2 axes, float maxPixels) {
    vec4 view = modelViewMatrix * vec4(center, 1.0);
    viewDepth = -view.z;
    if (viewDepth < 0.055 || opacity < 0.002) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    float metersPerPixel = 2.0 * viewDepth / (bufferHeight * projectionMatrix[1][1]);
    float coc = min(1.0, abs((viewDepth - lensFocus) / viewDepth * lensAperture));
    float padding = coc * lensBlur * metersPerPixel;
    softness = max(softness, smoothstep(0.05, 0.7, coc) * 0.60);
    opacity *= dimensions.y / (dimensions.y + padding * 0.6);
    dimensions = min(dimensions + padding, vec2(maxPixels * metersPerPixel));
    view.xy += axes * (sprite * dimensions);
    gl_Position = projectionMatrix * view;
  }
`;

const pathShader = /* glsl */ `
  uniform sampler2D ribbonPath;
  uniform int pathSamples;
  uniform int pathStride;
  uniform vec3 topAnchor;
  uniform float intensity;
  uniform float coverage;
  vec4 sampleRibbon(float u, out vec3 tangent) {
    float index = clamp(u, 0.0, 1.0) * float(pathSamples - 1);
    int start = min(int(index), pathSamples - 2);
    vec4 a = texelFetch(ribbonPath, ivec2(start * pathStride, 0), 0);
    vec4 b = texelFetch(ribbonPath, ivec2((start + 1) * pathStride, 0), 0);
    tangent = normalize(b.xyz - a.xyz);
    return mix(a, b, index - float(start));
  }
`;

export const magicVertex = /* glsl */ `
  ${common}
  ${windShader}
  ${pathShader}
  void main() {
    sprite = position.xy;
    softness = 0.0;
    crystal = 0.0;
    tail = 0.0;
    vec3 tangent;
    float size;
    vec3 center;
    float age = fract(phase.x + time / phase.w);
    float warm = pow(shape.z, 1.9);
    tint = mix(vec3(3.1, 1.13, 0.22), vec3(3.05, 2.34, 1.52), warm);
    vec2 dimensions;
    mat2 axes = mat2(1.0);

    #ifdef RIBBON
      int index = gl_InstanceID;
      bool stream = index < 96;
      float u = fract(phase.x + time * mix(0.026, 0.057, phase.z));
      if (stream) {
        float head = float(index / 16);
        float segment = float(index % 16) / 15.0;
        float rate = 0.051 + head * 0.0053;
        u = fract(0.133 + head * 0.1763 + time * rate + 0.022 * sin(time * 0.49 + head * 3.0)) -
          segment * mix(0.032, 0.096, fract(head * 0.61 + 0.7));
        opacity = (0.68 * exp(-5.4 * segment) + 0.12 * (1.0 - segment)) *
          fadeCycle(clamp(u, 0.0, 1.0), 0.036, 0.948);
        if ((detail < 0.5 && index % 2 == 1) || (detail < 1.5 && segment > 0.69)) opacity = 0.0;
        size = mix(0.019, 0.0045, segment);
        tint = mix(vec3(4.65, 2.53, 0.74), vec3(3.22, 1.34, 0.25), segment);
        crystal = index % 16 == 0 && detail > 0.5 ? 0.6 : 0.0;
        tail = 0.78 - 0.61 * segment;
      }

      vec4 path = sampleRibbon(u, tangent);
      vec3 lateral = normalize(cross(tangent, vec3(0.0, 1.0, 0.0)));
      float breathing = 0.62 + 0.38 * sin(u * 47.0 - time * 1.07 + 0.7 * sin(u * 37.0 + time * 0.37));
      center = path.xyz;
      if (!stream) {
        float broad = (0.028 + 0.095 * pow(shape.x, 3.0)) * path.w * scale;
        center += (lateral * (shape.y * 2.0 - 1.0) + vec3(0.0, shape.w * 2.0 - 1.0, 0.0)) * broad;
        center.xz += windDisplacement(path.xyz, age * 1.25, phase.z, 0.027);
        float fleck = smoothstep(0.89, 1.0, shape.z);
        opacity = mix(0.09, 0.40, shape.w) * (0.39 + 0.61 * breathing) * fadeCycle(u, 0.034, 0.932);
        size = mix(0.0055, 0.012, pow(shape.y, 2.0)) + fleck * 0.005;
        tail = smoothstep(0.86, 1.0, shape.x) * (detail > 0.5 ? 0.69 : 0.28);
      }
      vec2 direction = mat2(modelViewMatrix) * tangent.xy + modelViewMatrix[2].xy * tangent.z;
      direction = normalize(direction + vec2(0.00001, 0.0));
      axes = mat2(direction, vec2(-direction.y, direction.x));
      dimensions = vec2(size * mix(1.0, 3.5, tail), size);
    #else
      vec4 path = sampleRibbon(phase.y, tangent);
      float angle = shape.y * TAU + age * (shape.w - 0.5) * 1.9;
      vec3 drift = vec3(cos(angle), 0.0, sin(angle));
      float rise = mix(0.025, 0.49, pow(shape.z, 2.0)) * age;
      center = path.xyz + drift * scale * (0.030 + age * 0.24 * shape.w);
      center.y += scale * (rise + (shape.x - 0.5) * 0.16);
      if (phase.z < 0.14) {
        center = topAnchor + drift * scale * (0.04 + age * 0.25 * shape.x);
        center.y += scale * (rise - 0.12 * shape.z);
      } else if (phase.z > 0.70) {
        // Interior motes lie just inside the sampled envelope and disappear behind needles.
        center.xz = mix(center.xz, topAnchor.xz, 0.10 + 0.32 * shape.x);
        center.y -= 0.25 * shape.w * scale;
      }
      center.xz += windDisplacement(path.xyz, age * phase.w, phase.y, 0.12);
      float shimmer = 0.57 + 0.43 * pow(0.5 + 0.5 * sin(age * (12.0 + 13.0 * shape.z) + phase.y * TAU), 3.0);
      float gleam = smoothstep(0.978, 0.999, shape.w) * pow(shimmer, 3.0);
      opacity = (0.18 + 0.33 * shape.x + gleam * 0.44) * fadeCycle(age, 0.16, 0.61) * shimmer;
      size = mix(0.006, 0.017, pow(shape.x, 2.0)) + 0.029 * gleam;
      tint = mix(tint, vec3(4.8, 3.9, 2.7), gleam);
      crystal = detail > 0.5 ? gleam : 0.0;
      dimensions = vec2(size);
      axes = rotation(0.17 + 0.65 * shape.y);
    #endif
    #ifdef RIBBON
      opacity *= 1.0 - smoothstep(coverage, coverage + 0.06, u);
    #endif
    opacity *= min(1.0, intensity);
    tint *= max(1.0, intensity);
    billboard(center, dimensions * scale, axes, 24.0);
  }
`;

export const snowVertex = /* glsl */ `
  ${common}
  ${windShader}
  uniform vec3 volumeMin;
  uniform vec3 volumeSize;
  uniform float floorHeight;
  uniform vec3 snowLight;
  uniform vec3 snowFog;
  uniform float fogDensity;
  uniform bool environmentSnow;
  uniform bool winterTerrain;
  uniform bool winterHouse;
  uniform sampler2D winterHeight;
  uniform float winterRange;
  uniform float winterSeed;
  uniform vec4 houseTransform;
  uniform vec4 houseRoof;

  float collisionHeight(vec2 p) {
    float h = -0.19;
    if (winterTerrain && max(abs(p.x), abs(p.y)) < winterRange) {
      ivec2 size = textureSize(winterHeight, 0);
      vec2 samplePos = (p / (winterRange * 2.0) + 0.5) * vec2(size - 1);
      ivec2 i = clamp(ivec2(samplePos), ivec2(0), size - 2);
      vec2 f = samplePos - vec2(i);
      float a = mix(texelFetch(winterHeight, i, 0).r, texelFetch(winterHeight, i + ivec2(1, 0), 0).r, f.x);
      float b = mix(texelFetch(winterHeight, i + ivec2(0, 1), 0).r, texelFetch(winterHeight, i + ivec2(1, 1), 0).r, f.x);
      h = mix(a, b, f.y);
    }
    vec2 delta = p - houseTransform.xy;
    vec2 local = mat2(houseTransform.z, houseTransform.w, -houseTransform.w, houseTransform.z) * delta;
    if (winterHouse && abs(local.x) < houseRoof.y && abs(local.y) < houseRoof.x) {
      h = max(h, houseRoof.z - abs(local.y) * houseRoof.w);
    }
    return h;
  }

  void main() {
    sprite = position.xy;
    tail = 0.0;
    float velocity = mix(0.32, 0.76, pow(shape.x, 1.3)) * SPEED;
    vec3 extent = volumeSize;
    if (environmentSnow) extent = vec3(MAX_DISTANCE * 2.1, 11.0, MAX_DISTANCE * 2.1);
    float lifetime = extent.y / velocity;
    float age = fract(phase.x + time / lifetime);
    float lifeSeconds = age * lifetime;
    vec3 origin = volumeMin + vec3(phase.y, 1.0, phase.z) * extent;
    if (environmentSnow) {
      vec2 seedOffset = fract(vec2(winterSeed * 0.037, winterSeed * 0.093));
      origin = vec3((fract(vec2(phase.y, phase.z) + seedOffset) - 0.5).x * extent.x,
        9.8, (fract(vec2(phase.y, phase.z) + seedOffset) - 0.5).y * extent.z);
    }
    vec3 center = origin;
    center.y -= extent.y * (age * (0.91 + 0.09 * age));
    vec2 drift = windDisplacement(origin, lifeSeconds, shape.w, RESPONSE);
    drift += 0.19 * vec2(sin(lifeSeconds * 0.57 + shape.z * TAU), cos(lifeSeconds * 0.49 + phase.y * TAU));
    vec2 lower = environmentSnow ? cameraPosition.xz - extent.xz * 0.5 : volumeMin.xz;
    vec2 uv = fract((center.xz - lower + drift) / extent.xz);
    center.xz = lower + uv * extent.xz;
    float floor = environmentSnow ? collisionHeight(center.xz) : floorHeight;
    float edge = min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y));
    float distance = length((modelViewMatrix * vec4(center, 1.0)).xyz);
    opacity = fadeCycle(age, 0.09, 0.87) * smoothstep(0.0, 0.075, edge) *
      smoothstep(floor + 0.11, floor + 0.50, center.y) *
      smoothstep(MIN_DISTANCE, ENTER_DISTANCE, distance) *
      (1.0 - smoothstep(LEAVE_DISTANCE, MAX_DISTANCE, distance));
    opacity *= OPACITY * (0.42 + shape.y * 0.58);
    float size = SIZE * mix(0.59, 1.46, pow(shape.x, 2.0));
    crystal = detail > 0.5 && shape.w > CRYSTAL - max(0.0, detail - 2.0) * 0.035 ? 1.0 : 0.0;
    softness = SOFTNESS;
    float fog = 1.0 - exp(-pow(distance * fogDensity, 2.0));
    tint = mix(snowLight * (0.79 + 0.31 * phase.y), snowFog, fog);
    opacity *= 1.0 - fog * 0.74;
    float angle = shape.z * TAU + lifeSeconds * (shape.y - 0.5) * 1.0;
    billboard(center, vec2(size * mix(0.72, 1.0, shape.z), size), rotation(angle), MAX_PIXELS);
  }
`;

export const particleFragment = /* glsl */ `
  uniform int debugView;
  uniform float debugFar;
  varying vec2 sprite;
  varying vec3 tint;
  varying float opacity;
  varying float crystal;
  varying float softness;
  varying float viewDepth;
  varying float tail;

  float snowCrystal(vec2 p) {
    // Fold six arms onto a single wedge and evaluate its spine and side branches.
    float angle = mod(atan(p.y, p.x) + 0.523599, 1.047198) - 0.523599;
    vec2 q = length(p) * vec2(cos(angle), abs(sin(angle)));
    float spine = (1.0 - smoothstep(0.027, 0.10, q.y)) * (1.0 - smoothstep(0.74, 0.91, q.x));
    float branches = (1.0 - smoothstep(0.021, 0.075, abs(q.y - abs(q.x - 0.61) * 0.62))) *
      smoothstep(0.39, 0.52, q.x) * (1.0 - smoothstep(0.77, 0.86, q.x));
    return max(spine, branches * 0.72);
  }

  void main() {
    float r2 = dot(sprite, sprite);
    if (r2 >= 1.0) discard;
    float edge = 1.0 - smoothstep(0.61, 1.0, r2);
    float core = exp(-r2 * mix(5.2, 2.7, softness)) * edge;
    float profile = core;
    #ifdef SNOW
      if (crystal > 0.5 && softness < 0.5) profile = mix(core, snowCrystal(sprite), 0.76 - softness);
    #else
      if (crystal > 0.02) {
        float rays = exp(-min(abs(sprite.x), abs(sprite.y)) * 38.0) * exp(-r2 * 1.4) * edge;
        profile += rays * crystal * 0.52;
      }
      profile *= 1.0 - 0.64 * tail * smoothstep(0.02, 0.98, -sprite.x);
    #endif
    float alpha = opacity * profile;
    if (alpha < 0.002) discard;
    vec3 color = tint * mix(0.73, 1.0, core);
    if (debugView == 1) color = clamp(tint, 0.0, 3.0) * 0.33;
    if (debugView == 2) color = vec3(alpha);
    if (debugView == 3) color = vec3(1.0 - clamp(viewDepth / debugFar, 0.0, 1.0));
    gl_FragColor = vec4(color, debugView == 0 ? alpha : max(0.45, profile));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
