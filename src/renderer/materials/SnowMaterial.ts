import { MaterialLibrary } from './MaterialLibrary';
import { surfacePixels, tileNoise } from './ProceduralSurface';

export function snowMaterial(library: MaterialLibrary, use: 'branch' | 'ground' | 'terrain' | 'swatch' = 'branch') {
  const terrain = use === 'terrain';
  const ground = use === 'ground' || terrain;
  const relief = library.proceduralTexture('snow-grain/73', 128, 128, false, () => {
    const drift = tileNoise(73, 8, 8), grains = tileNoise(74, 63, 61), pockets = tileNoise(75, 27, 25);
    return surfacePixels(128, 128, (u, v) => {
      const coarse = drift(u, v), powder = pockets(u, v), crystals = grains(u, v) ** 5;
      return [104 + coarse * 45 + powder * 58 + crystals * 43,
        213 + coarse * 24 - crystals * 62, 145 + coarse * 70 + powder * 40];
    });
  });
  return library.standard({
    color: ground ? '#f0f4fb' : '#dce8ef', vertexColors: use !== 'swatch', bumpMap: relief,
    bumpScale: ground ? 0.013 : 0.0032, roughnessMap: relief, roughness: 1,
  }, 'snow-' + use, {
    key: terrain ? 'snow-terrain/1' : 'snow-scatter/2',
    extend(shader) {
      if (terrain) {
        shader.vertexShader = shader.vertexShader.replace('#include <common>', `
          #include <common>
          attribute float snowPacking;
          varying float pack;
        `).replace('#include <begin_vertex>', `
          #include <begin_vertex>
          pack = snowPacking;
        `);
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `
          #include <common>
          varying float pack;
        `);
      }
      shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        ${terrain ? 'roughnessFactor = mix(roughnessFactor, 0.58 + 0.20 * texelRoughness.g, pack);' : ''}
        diffuseColor.rgb *= mix(vec3(0.78, 0.85, 0.91), vec3(1.05, 1.02, 0.98), texelRoughness.b);
        `).replace('#include <aomap_fragment>', `
        #include <aomap_fragment>
        // A restrained broad retroreflection lobe in the diffuse response of packed powder.
        float powderFacing = pow(saturate(dot(normal, geometryViewDir)), 3.0);
        reflectedLight.directDiffuse *= 0.97 + 0.085 * powderFacing;
        reflectedLight.indirectDiffuse *= 1.04;`);
    },
  });
}
