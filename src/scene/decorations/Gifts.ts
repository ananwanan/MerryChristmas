import {
  BoxGeometry, BufferGeometry, ConeGeometry, CubicBezierCurve3, CylinderGeometry, DoubleSide, Group, LatheGeometry, MathUtils,
  Mesh, MeshStandardMaterial, PlaneGeometry, SphereGeometry, Vector2, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ResourceManager } from '../../resources/ResourceManager';
import { beveledRectangle, ribbon, satin, wrapping } from './DecorationGeometry';
import type { GiftPlacement } from './DecorationLayout';

export interface GiftState {
  from: number;
  target: 0 | 1;
  since: number;
}
export const giftDuration = 0.85;
export function giftProgress(state: GiftState, time: number) {
  const t = MathUtils.smoothstep(time - state.since, 0, giftDuration);
  return MathUtils.lerp(state.from, state.target, t);
}

export class GiftGraphics {
  readonly group = new Group();
  private readonly lid = new Group();
  private readonly glow: Mesh<PlaneGeometry, MeshStandardMaterial>;
  private readonly lidMaterial;

  constructor(owner: ResourceManager, readonly placement: GiftPlacement, paper: MeshStandardMaterial,
    band: MeshStandardMaterial, detail: number) {
    const { size: s } = placement;
    this.group.name = placement.id;
    this.group.userData.giftId = placement.id;
    this.group.position.copy(placement.position).addScaledVector(placement.normal, 0.012);
    this.group.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), placement.normal);
    this.group.rotateY(placement.yaw);
    const dark = owner.own(new MeshStandardMaterial({ color: 0x3c2424, roughness: 0.93, side: DoubleSide }));
    // Four folded walls leave an actual opening beneath the lid.
    const rim = 0.018;
    const batches = new Map<Group, Map<MeshStandardMaterial, BufferGeometry[]>>();
    const add = (parent: Group, material: MeshStandardMaterial, geometry: BufferGeometry) => {
      const materials = batches.get(parent) ?? new Map<MeshStandardMaterial, BufferGeometry[]>();
      const pieces = materials.get(material) ?? [];
      pieces.push(geometry);
      materials.set(material, pieces);
      batches.set(parent, materials);
    };
    const block = (size: Vector3, position: Vector3, material: MeshStandardMaterial, parent: Group, bevel = 0.006) => {
      add(parent, material, beveledRectangle(size.x, size.y, size.z, bevel, detail).translate(...position.toArray()));
    };
    for (const sign of [-1, 1]) {
      block(new Vector3(s.x, s.y, rim), new Vector3(0, s.y / 2, sign * (s.z - rim) / 2), paper, this.group, 0.008);
      block(new Vector3(rim, s.y, s.z - rim * 2), new Vector3(sign * (s.x - rim) / 2, s.y / 2, 0), paper, this.group, 0.008);
      block(new Vector3(0.043, s.y * 0.97, 0.008), new Vector3(0, s.y / 2, sign * (s.z / 2 + 0.009)), band, this.group, 0.002);
      block(new Vector3(0.008, s.y * 0.97, 0.043), new Vector3(sign * (s.x / 2 + 0.009), s.y / 2, 0), band, this.group, 0.002);
    }
    block(new Vector3(s.x - 0.025, 0.018, s.z - 0.025), new Vector3(0, 0.024, 0), dark, this.group);
    this.lidMaterial = owner.own(paper.clone());
    block(new Vector3(s.x + 0.027, 0.052, s.z + 0.026), new Vector3(), this.lidMaterial, this.lid, 0.009);
    block(new Vector3(s.x + 0.039, 0.008, 0.049), new Vector3(0, 0.038, 0), band, this.lid, 0.002);
    block(new Vector3(0.049, 0.008, s.z + 0.039), new Vector3(0, 0.039, 0), band, this.lid, 0.002);
    block(new Vector3(0.053, 0.029, 0.05), new Vector3(0, 0.057, 0), band, this.lid, 0.005);
    for (const sign of [-1, 1]) {
      const start = new Vector3(sign * 0.009, 0.061, 0);
      const loop = new CubicBezierCurve3(start, new Vector3(sign * s.x * 0.61, 0.080, -0.075),
        new Vector3(sign * s.x * 0.67, 0.204, 0.047), new Vector3(sign * 0.013, 0.077, 0.003));
      const tail = new CubicBezierCurve3(start, new Vector3(sign * s.x * 0.2, 0.051, 0.032),
        new Vector3(sign * s.x * 0.45, 0.055, 0.099), new Vector3(sign * s.x * 0.47, 0.029, 0.104));
      for (const [curve, tapered] of [[loop, false], [tail, true]] as const) {
        const strip = ribbon(curve, 0.048, detail * 10 + 10, tapered);
        add(this.lid, band, strip.toNonIndexed());
        strip.dispose();
      }
    }
    for (const [parent, materials] of batches) for (const [material, pieces] of materials) {
      const geometry = owner.own(mergeGeometries(pieces));
      pieces.forEach(piece => piece.dispose());
      const mesh = new Mesh(geometry, material);
      mesh.receiveShadow = true;
      mesh.castShadow = parent === this.group && detail > 1;
      parent.add(mesh);
    }
    this.glow = new Mesh(owner.own(new PlaneGeometry(s.x * 0.88, s.z * 0.83)),
      owner.own(new MeshStandardMaterial({ color: 0xb0632e, emissive: 0xffb34d, emissiveIntensity: 0.7 })));
    this.glow.rotation.x = -Math.PI / 2;
    this.glow.position.y = 0.04;
    this.group.add(this.lid, this.glow);
    this.update(0);
  }

  update(progress: number) {
    this.lid.position.set(progress * 0.038, this.placement.size.y + 0.021 + progress * 0.31, -progress * 0.075);
    this.lid.rotation.set(-0.62 * progress, 0.2 * progress, -0.13 * progress);
    this.glow.visible = progress > 0.035;
    this.glow.material.emissiveIntensity = 0.25 + 2.5 * progress;
  }

  highlight(active: boolean) {
    this.lidMaterial.emissive.setHex(active ? 0xffbb75 : 0);
    this.lidMaterial.emissiveIntensity = 0.20;
  }
}

export function giftMaterials(owner: ResourceManager, resolution: number) {
  const pairs = [['#65152a', '#dcb179'], ['#164b43', '#d4b684'], ['#c5a16c', '#764025'], ['#e0d1af', '#a65645']];
  return pairs.map(([base, motif], i) => ({
    paper: owner.own(new MeshStandardMaterial({ map: wrapping(owner, resolution, base, motif, i % 2), roughness: 0.72, metalness: 0.11 })),
    band: owner.own(satin([0xe3b572, 0xcca258, 0x921f37, 0x346255][i])),
  }));
}

export function snowman(owner: ResourceManager, detail: number) {
  const group = new Group();
  const snow = owner.own(new MeshStandardMaterial({ color: 0xe1ecf5, roughness: 0.93 }));
  const coal = owner.own(new MeshStandardMaterial({ color: 0x232838, roughness: 0.85 }));
  const wool = owner.own(new MeshStandardMaterial({ color: 0x922539, roughness: 0.92 }));
  const wood = owner.own(new MeshStandardMaterial({ color: 0x422921 }));
  const sphere = owner.own(new SphereGeometry(1, 10 + detail * 4, 8 + detail * 3));
  const ball = (x: number, y: number, z: number, radius: number, material: MeshStandardMaterial) => {
    const mesh = new Mesh(sphere, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(radius, radius * 0.96, radius);
    group.add(mesh);
  };
  ball(0, 0.145, 0, 0.157, snow);
  ball(0.013, 0.356, 0, 0.125, snow);
  ball(0.022, 0.522, 0.006, 0.092, snow);
  for (const x of [-0.011, 0.055]) ball(x, 0.549, 0.087, 0.009, coal);
  for (const y of [0.31, 0.36, 0.405]) ball(0.016, y, 0.122, 0.011, coal);
  const scarf = new Mesh(owner.own(new LatheGeometry([new Vector2(0.086, 0.44), new Vector2(0.114, 0.443),
    new Vector2(0.108, 0.479), new Vector2(0.087, 0.48)], 20)), wool);
  group.add(scarf);
  const tail = new Mesh(owner.own(new BoxGeometry(0.047, 0.13, 0.016)), wool);
  tail.rotation.z = -0.18;
  tail.position.set(0.057, 0.41, 0.107);
  group.add(tail);
  const nose = new Mesh(owner.own(new ConeGeometry(0.018, 0.076, 12)), owner.own(new MeshStandardMaterial({ color: 0xd56e32 })));
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0.021, 0.523, 0.118);
  group.add(nose);
  for (const sign of [-1, 1]) {
    const arm = new Mesh(owner.own(new CylinderGeometry(0.005, 0.01, 0.16, 7)), wood);
    arm.rotation.z = -sign * 1.02;
    arm.position.set(sign * 0.168, 0.365, 0.008);
    group.add(arm);
  }
  return group;
}
