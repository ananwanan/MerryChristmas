import { BufferGeometry, Float32BufferAttribute, Group, MathUtils, Mesh, MeshPhysicalMaterial,
  Vector2, type Object3D, type Vector3 } from 'three';
import type { ResourceManager } from '../../resources/ResourceManager';

export interface CocoEye {
  readonly frame: Group;
  pose(open: number, pitch: number, yaw: number, pupilWidth: number): void;
}

type FaceSurface = (x: number, y: number, offset?: number) => Vector3;

function eyeSurface(frame: Group, side: number, fit?: FaceSurface) {
  const slices = 28;
  const rings = 7;
  const width = .028, height = .022;
  const columns = 7, rows = 5;
  const roll = side * .11;
  const c = Math.cos(roll), s = Math.sin(roll);
  // Sample a small grid so the eyelid conforms to either coat LOD without a ray per vertex.
  const depths = fit && Array.from({ length: rows }, (_, j) => Array.from({ length: columns }, (_, i) => {
    const x = (i / (columns - 1) * 2 - 1) * width;
    const y = (j / (rows - 1) * 2 - 1) * height;
    return fit(frame.position.x + c * x - s * y, frame.position.y + s * x + c * y).z;
  }));
  const position: number[] = [], uv: number[] = [];
  const indices: number[] = [];
  function vertex(u: number, v: number, radius: number) {
    const x = u * width;
    const y = v * (.019 - .003 * Math.abs(u)) + .001 * (1 - u * u);
    let z = .004 + .010 * (1 - radius * radius);
    if (depths) {
      const column = (x / width + 1) * (columns - 1) * .5;
      const row = (y / height + 1) * (rows - 1) * .5;
      const i = Math.min(columns - 2, Math.floor(column)), j = Math.min(rows - 2, Math.floor(row));
      const top = MathUtils.lerp(depths[j][i], depths[j][i + 1], column - i);
      const bottom = MathUtils.lerp(depths[j + 1][i], depths[j + 1][i + 1], column - i);
      z = MathUtils.lerp(top, bottom, row - j) + .00135 + .0016 * (1 - radius * radius) ** 2;
    }
    position.push(c * x - s * y, s * x + c * y, z);
    uv.push((u + 1) * .5, (v + 1) * .5);
  }
  vertex(0, 0, 0);
  for (let ring = 1; ring <= rings; ring++) {
    const radius = ring / rings;
    const start = 1 + (ring - 1) * slices;
    for (let step = 0; step < slices; step++) {
      const angle = step * 2 * Math.PI / slices;
      vertex(Math.cos(angle) * radius, Math.sin(angle) * radius, radius);
      const current = start + step, next = start + (step + 1) % slices;
      if (ring === 1) indices.push(0, current, next);
      else indices.push(current - slices, current, next, current - slices, next, next - slices);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

const eyeUniforms = /* glsl */ `
  uniform float cocoEyeOpen;
  uniform float cocoPupilWidth;
  uniform vec2 cocoEyeAim;
  varying vec2 vCocoEye;
`;

const eyeShading = /* glsl */ `
  vec2 eyeSurface = vCocoEye * 2.0 - 1.0;
  float eyeX = eyeSurface.x / 0.80;
  float eyeArch = sqrt(max(0.0, 1.0 - eyeX * eyeX));
  float eyeOpenness = max(0.0, (cocoEyeOpen - 0.055) / 0.945);
  float eyeSeam = 0.045 - 0.15 * eyeArch;
  float upperLid = mix(eyeSeam, 0.68 * eyeArch + 0.045, eyeOpenness);
  float lowerLid = mix(eyeSeam, -0.57 * eyeArch + 0.045, eyeOpenness);
  float eyeMargin = min(upperLid - eyeSurface.y, eyeSurface.y - lowerLid);
  float eyeAA = max(0.014, fwidth(eyeSurface.y));
  float eyeCorners = 1.0 - smoothstep(0.95, 1.0, abs(eyeX));
  float eyeAperture = smoothstep(0.0, eyeAA, eyeMargin) * eyeCorners;
  float eyeLiner = smoothstep(-0.045 - eyeAA, -0.022, eyeMargin) * eyeCorners;
  #ifdef COCO_CONFORMING_EYE
    if (max(eyeLiner, eyeAperture) < 0.21) discard;
    vec3 eyelidColor = vec3(0.006, 0.0045, 0.006);
  #else
    vec3 eyelidColor = mix(vec3(0.018, 0.016, 0.022), vec3(0.006, 0.0045, 0.006), eyeLiner);
  #endif

  vec2 irisUV = (eyeSurface - cocoEyeAim - vec2(0.0, 0.04)) / vec2(0.576, 0.647);
  float irisRadius = length(irisUV);
  float irisAngle = atan(irisUV.y, irisUV.x + 0.000001);
  float irisVeins = sin(49.0 * irisAngle + 2.0 * sin(17.0 * irisRadius + irisAngle * 3.0));
  irisVeins += 0.45 * sin(83.0 * irisAngle - 11.0 * irisRadius);
  irisVeins *= 1.0 - smoothstep(0.05, 0.17, fwidth(irisAngle));
  float irisAmber = 1.0 - smoothstep(0.27, 0.85, irisRadius);
  vec3 irisColor = mix(vec3(0.139, 0.215, 0.103), vec3(0.435, 0.273, 0.062), irisAmber);
  irisColor *= (0.94 + 0.13 * irisVeins) * (0.64 + 0.36 * (1.0 - smoothstep(0.79, 1.0, irisRadius)));
  float pupil = length(vec2(irisUV.x / cocoPupilWidth, irisUV.y / 0.79));
  irisColor = mix(vec3(0.0038, 0.0050, 0.0055), irisColor, smoothstep(0.96, 1.04, pupil));
  irisColor = mix(vec3(0.025, 0.030, 0.024), irisColor, 1.0 - smoothstep(0.95, 1.0, irisRadius));
  irisColor *= mix(0.61, 1.0, smoothstep(0.0, 0.36, upperLid - eyeSurface.y));

  // Broad, restrained glints keep the eyes legible without a close-up light rig.
  vec2 keyUV = (eyeSurface - vec2(-0.23, 0.33)) / vec2(0.13, 0.105);
  vec2 fillUV = (eyeSurface - vec2(0.31, -0.22)) / vec2(0.075, 0.065);
  float keyGlint = 1.0 - smoothstep(0.20, 1.10, length(keyUV));
  float fillGlint = 1.0 - smoothstep(0.08, 1.1, length(fillUV));
  vec3 eyeGlints = keyGlint * vec3(0.35, 0.37, 0.41) + fillGlint * vec3(0.15, 0.087, 0.036);
  diffuseColor.rgb *= mix(eyelidColor, irisColor + eyeGlints, eyeAperture);
  totalEmissiveRadiance += eyeGlints * eyeAperture * 0.18;
`;

export function createCocoEyes(owner: ResourceManager, head: Object3D, fit?: FaceSurface): CocoEye[] {
  return [1, -1].map((side) => {
    const open = { value: 1 }, pupilWidth = { value: .37 }, aim = { value: new Vector2() };
    const material = owner.own(new MeshPhysicalMaterial({ roughness: .8, clearcoat: .58, clearcoatRoughness: .18 }));
    const shaderDefines = fit ? '#define COCO_CONFORMING_EYE\n' : '';
    material.customProgramCacheKey = () => fit ? 'coco-conforming-eye' : 'coco-almond-eye';
    material.onBeforeCompile = (shader) => {
      shader.uniforms.cocoEyeOpen = open;
      shader.uniforms.cocoPupilWidth = pupilWidth;
      shader.uniforms.cocoEyeAim = aim;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vCocoEye;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvCocoEye = uv;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + shaderDefines + eyeUniforms)
        .replace('#include <color_fragment>', '#include <color_fragment>\n' + eyeShading)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.26, eyeAperture);')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat *= eyeAperture;\n#endif');
    };

    const frame = new Group();
    frame.position.set(side * .042, .029, fit ? 0 : .058);
    if (!fit) frame.rotation.set(-.045, side * .21, 0);
    const surface = owner.own(eyeSurface(frame, side, fit));
    frame.add(new Mesh(surface, material));
    head.add(frame);
    return {
      frame,
      pose(aperture: number, pitch: number, yaw: number, width: number) {
        open.value = MathUtils.clamp(aperture, 0, 1);
        pupilWidth.value = MathUtils.clamp(width / .0155, .22, .65);
        aim.value.set(MathUtils.clamp(yaw, -.21, .21), MathUtils.clamp(-pitch, -.14, .14));
      },
    };
  });
}
