import { CatmullRomCurve3, Color, Group, InstancedMesh, LatheGeometry, Mesh, MeshStandardMaterial,
  Object3D, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3 } from 'three';
import type { ResourceManager } from '../../resources/ResourceManager';

export function christmasProps(owner: ResourceManager, detail: number) {
  const gold = owner.own(new MeshStandardMaterial({ color: 0xd5a259, roughness: 0.29, metalness: 0.76, side: 2 }));
  const bell = new Group();
  const profile = [[0.032, 0.094], [0.047, 0.086], [0.056, 0.065], [0.060, 0.024],
    [0.073, -0.022], [0.095, -0.042], [0.094, -0.052], [0.082, -0.049], [0.063, -0.029], [0.045, 0.031], [0.028, 0.081]];
  bell.add(new Mesh(owner.own(new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), 12 + detail * 6)), gold));
  const clapper = new Mesh(owner.own(new SphereGeometry(0.019, 10, 6)), gold);
  clapper.position.y = -0.046;
  const hanger = new Mesh(owner.own(new TorusGeometry(0.018, 0.005, 6, 14)), gold);
  hanger.position.y = 0.108;
  bell.add(clapper, hanger);

  const curve = new CatmullRomCurve3([
    new Vector3(0, -0.15, 0), new Vector3(0, 0.03, 0), new Vector3(0, 0.103, 0),
    new Vector3(0.027, 0.145, 0), new Vector3(0.069, 0.133, 0), new Vector3(0.083, 0.091, 0),
  ]);
  const sugar = owner.own(new MeshStandardMaterial({ color: 0xffeee0, roughness: 0.3 }));
  sugar.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec2 candyUV;\n' + shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\ncandyUV = uv;');
    shader.fragmentShader = 'varying vec2 candyUV;\n' + shader.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\nfloat stripe = fract(candyUV.x * 10.0 + candyUV.y); diffuseColor.rgb *= mix(vec3(1.0), vec3(0.52, 0.018, 0.039), smoothstep(0.51, 0.55, stripe) * (1.0 - smoothstep(0.95, 0.99, stripe)));');
  };
  sugar.customProgramCacheKey = () => 'm6-candy-stripe';
  const cane = new Mesh(owner.own(new TubeGeometry(curve, 30 + detail * 6, 0.019, 10, false)), sugar);

  const scale = owner.own(new SphereGeometry(1, 7, 5));
  const brown = owner.own(new MeshStandardMaterial({ color: 0x8e5b36, roughness: 0.84 }));
  const cone = owner.own(new InstancedMesh(scale, brown, 54));
  const pose = new Object3D();
  for (let i = 0; i < 54; i++) {
    const t = i / 53, angle = i * 2.399963;
    const radius = 0.043 * Math.sin(Math.PI * (0.13 + t * 0.87));
    pose.position.set(Math.cos(angle) * radius, t * 0.16, Math.sin(angle) * radius);
    pose.rotation.set(0.56, -angle, 0);
    pose.scale.set(0.024 * (1 - t * 0.56), 0.036, 0.015);
    pose.updateMatrix();
    cone.setMatrixAt(i, pose.matrix);
    cone.setColorAt(i, new Color(i % 7 === 0 ? 0xf4e5cf : 0xad8b6d));
  }
  return { bell, cane, cone };
}
