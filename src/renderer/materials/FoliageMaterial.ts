import { Color, DoubleSide, Vector3 } from 'three';
import { MaterialLibrary } from './MaterialLibrary';

export class FoliageLighting {
  readonly strength = { value: 1 };
  readonly rim = { value: new Vector3() };
  readonly rimColor = { value: new Color() };
  readonly moon = { value: new Vector3() };
  readonly moonColor = { value: new Color() };
}

export function foliageMaterial(library: MaterialLibrary, lighting: FoliageLighting, detail: 0 | 1 | 2) {
  const bare = { color: '#f2f7ed', roughness: detail === 2 ? 0.67 : 0.76, vertexColors: true, side: DoubleSide };
  if (detail === 0) return library.standard(bare, 'needle-low');
  return library.standard(bare, detail === 2 ? 'needle-close' : 'needle-distance', {
    key: 'needle/1/' + detail,
    extend(shader) {
      Object.assign(shader.uniforms, {
        needleTransmission: lighting.strength, needleRim: lighting.rim, needleRimColor: lighting.rimColor,
        needleMoon: lighting.moon, needleMoonColor: lighting.moonColor,
      });
      shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
        varying vec2 needleBlade;
        varying vec3 needleRimView;
        varying vec3 needleMoonView;`).replace('#include <begin_vertex>', `#include <begin_vertex>
        needleBlade = position.xy;
        needleRimView = mat3(viewMatrix) * needleRim;
        needleMoonView = mat3(viewMatrix) * needleMoon;`)
        .replace('#include <common>', `#include <common>
        uniform vec3 needleRim;
        uniform vec3 needleMoon;`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
        varying vec2 needleBlade;
        varying vec3 needleRimView;
        varying vec3 needleMoonView;
        uniform float needleTransmission;
        uniform vec3 needleRimColor;
        uniform vec3 needleMoonColor;
        float thinLeaf(vec3 lightDir, vec3 n, vec3 eye) {
          // Double-sided normals face the current viewer. Transmission needs the opposite hemisphere.
          float back = saturate(0.26 - dot(n, lightDir));
          float scatter = saturate(dot(-lightDir, eye));
          return back * (0.18 + 0.82 * scatter * scatter);
        }`).replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb *= mix(vec3(0.87, 0.91, 0.87), vec3(1.13, 1.07, 0.87), saturate(needleBlade.y));
        ${detail === 2 ? `
          float needleWidthPixels = 1.0 / max(fwidth(needleBlade.x), 0.001);
          float grainFade = smoothstep(5.0, 22.0, needleWidthPixels);
          float midrib = 1.0 - smoothstep(0.015, 0.10, abs(needleBlade.x));
          float fiber = cos(needleBlade.x * 27.0 + sin(needleBlade.y * 8.0) * 0.21);
          diffuseColor.rgb *= 1.0 + grainFade * (0.029 * fiber + 0.075 * midrib);
        ` : ''}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        ${detail === 2 ? `
          roughnessFactor = mix(0.76, roughnessFactor - 0.035 * midrib, grainFade);
          vec3 dX = dFdx(vViewPosition), dY = dFdy(vViewPosition);
          vec3 across = dX * dFdy(needleBlade.y) - dY * dFdx(needleBlade.y);
          normal = normalize(normal + across * inversesqrt(max(dot(across, across), 1.0e-14))
            * (0.043 * grainFade * sin(needleBlade.x * 27.0)));
        ` : ''}`)
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        if (needleTransmission > 0.0) {
          float edge = smoothstep(0.10, 0.58, abs(needleBlade.x));
          float thinness = mix(0.34, 0.90, max(saturate(needleBlade.y), edge * 0.82));
          vec3 transmitted = needleRimColor * thinLeaf(needleRimView, normal, geometryViewDir)
            + needleMoonColor * thinLeaf(needleMoonView, normal, geometryViewDir);
          reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.24, 1.00, 0.66)
            * transmitted * (thinness * needleTransmission);
        }`);
    },
  });
}
