import {
  CatmullRomCurve3, Color, CylinderGeometry, Group, InstancedBufferAttribute, InstancedMesh,
  LatheGeometry, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Object3D, PointLight, SphereGeometry,
  TorusGeometry, TubeGeometry, Vector2, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ResourceManager } from '../../resources/ResourceManager';
import type { QualityPreset } from '../../settings/QualityPreset';
import { wrapping } from './DecorationGeometry';
import type { DecorationLayout } from './DecorationLayout';
import { palettes } from './DecorationTheme';

export function ornaments(owner: ResourceManager, layout: DecorationLayout, budget: QualityPreset['decorations']) {
  const parent = new Group();
  const transform = new Object3D();
  const body = owner.own(new SphereGeometry(1, budget.segments, Math.ceil(budget.segments * 0.68)));
  const drop = owner.own(new LatheGeometry([
    [0, -1], [0.26, -0.77], [0.54, -0.45], [0.74, -0.1], [0.74, 0.22], [0.59, 0.55], [0.29, 0.85], [0.19, 1],
  ].map(([x, y]) => new Vector2(x, y)), budget.segments));
  const cap = new CylinderGeometry(0.25, 0.31, 0.19, budget.detail * 4 + 6);
  const ring = new TorusGeometry(0.16, 0.041, 5, 12);
  cap.translate(0, 0.94, 0);
  ring.translate(0, 1.15, 0);
  const hardware = owner.own(mergeGeometries([cap, ring]));
  cap.dispose();
  ring.dispose();
  const gold = owner.own(new MeshStandardMaterial({ color: 0xd5af66, roughness: 0.33, metalness: 0.74 }));
  const placements = layout.ornaments.slice(0, budget.ornaments);
  const caps = owner.own(new InstancedMesh(hardware, gold, placements.length));
  const hooks = owner.own(new InstancedMesh(owner.own(new CylinderGeometry(0.0019, 0.0019, 1, 5)), gold, placements.length));
  const up = new Vector3(0, 1, 0);
  placements.forEach((item, i) => {
    transform.position.copy(item.position);
    transform.rotation.set(0, item.yaw, 0);
    transform.scale.setScalar(item.radius);
    transform.updateMatrix();
    caps.setMatrixAt(i, transform.matrix);
    const start = item.position.clone().addScaledVector(up, item.radius * 1.24);
    const end = item.attachment.position.clone().addScaledVector(item.attachment.tangent, 0.008);
    const span = end.clone().sub(start);
    transform.position.copy(start).lerp(end, 0.5);
    transform.quaternion.setFromUnitVectors(up, span.clone().normalize());
    transform.scale.set(1, span.length(), 1);
    transform.updateMatrix();
    hooks.setMatrixAt(i, transform.matrix);
  });
  parent.add(caps, hooks);
  const palette = palettes[layout.theme].ornaments;
  for (const [finish, [metalness, roughness, coat]] of [
    [0.28, 0.19, 0.96], [0.79, 0.29, 0.32], [0.94, 0.13, 0.28],
    [0.07, 0.63, 0.08], [0.31, 0.38, 0.49], [0.27, 0.22, 0.93],
  ].entries()) {
    const items = placements.filter(item => item.finish === finish);
    if (!items.length) continue;
    const tint = new Color(palette[finish]);
    const map = finish === 4 ? wrapping(owner, budget.texture, '#' + tint.getHexString(), '#eed6a4', 0) : null;
    const material = owner.own(new MeshPhysicalMaterial({ color: map ? 0xffffff : tint, map, metalness, roughness,
      clearcoat: coat, clearcoatRoughness: 0.16, envMapIntensity: 1.35 }));
    const batch = owner.own(new InstancedMesh(finish === 5 ? drop : body, material, items.length));
    items.forEach((item, i) => {
      transform.position.copy(item.position);
      transform.rotation.set(0, item.yaw, 0);
      transform.scale.setScalar(item.radius);
      transform.updateMatrix();
      batch.setMatrixAt(i, transform.matrix);
      batch.setColorAt(i, new Color().setScalar(0.85 + 0.15 * Math.sin(item.yaw / 2)));
    });
    parent.add(batch);
  }
  return parent;
}

export function fairyLights(owner: ResourceManager, layout: DecorationLayout, budget: QualityPreset['decorations'], theme = layout.theme) {
  const group = new Group();
  const points = layout.bulbs.filter((_, i) => Math.floor((i + 1) * budget.bulbs / layout.bulbs.length) >
    Math.floor(i * budget.bulbs / layout.bulbs.length));
  const palette = palettes[theme].bulbs;
  const colorFor = (value: number) => palette[value < 0.76 ? Math.floor(value / 0.76 * Math.min(3, palette.length)) :
    Math.min(palette.length - 1, 3 + Math.floor((value - 0.76) / 0.24 * Math.max(1, palette.length - 3)))];
  const uniforms = { clock: { value: 0 }, mode: { value: 1 }, intensity: { value: 1 }, sequence: { value: 1 } };
  const glass = owner.own(new MeshStandardMaterial({ color: 0x261c18, roughness: 0.24, metalness: 0.05,
    emissive: 0xffffff, emissiveIntensity: 1 }));
  glass.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = 'attribute vec2 timing; varying vec2 bulbTiming;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nbulbTiming = timing;');
    shader.fragmentShader = 'varying vec2 bulbTiming; uniform float clock, mode, intensity, sequence;\n' + shader.fragmentShader
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float phase = bulbTiming.x;
        float breath = 1.0;
        if (mode == 1.0) breath = 0.84 + 0.16 * sin(clock * 1.32 + phase);
        if (mode == 2.0) breath = 0.66 + 0.43 * pow(0.5 + 0.5 * sin(clock * 1.74 + phase), 4.0);
        if (mode == 3.0) breath = 0.76 + 0.24 * sin(clock * 1.88 - bulbTiming.y * 19.0);
        if (mode == 4.0) breath = smoothstep(bulbTiming.y - 0.10, bulbTiming.y + 0.015, sequence);
        totalEmissiveRadiance *= vColor.rgb * (breath * intensity * 2.30);
      `);
  };
  glass.customProgramCacheKey = () => 'm6-fairy-bulb-v1';
  const size = 0.0105;
  const geometry = owner.own(new SphereGeometry(size, 8, 6));
  geometry.scale(0.84, 1.35, 0.84);
  const timings = points.flatMap((p, i) => [p.phase, i / points.length]);
  geometry.setAttribute('timing', new InstancedBufferAttribute(new Float32Array(timings), 2));
  const bulbs = owner.own(new InstancedMesh(geometry, glass, points.length));
  const fittings = owner.own(new MeshStandardMaterial({ color: 0x33423a, roughness: 0.72, metalness: 0.14 }));
  const sockets = owner.own(new InstancedMesh(owner.own(new CylinderGeometry(0.01, 0.013, 0.021, 6)), fittings, points.length));
  const matrix = new Matrix4();
  points.forEach((p, i) => {
    bulbs.setMatrixAt(i, matrix.makeTranslation(p.position.x, p.position.y, p.position.z));
    bulbs.setColorAt(i, new Color(colorFor(p.color)));
    sockets.setMatrixAt(i, matrix.makeTranslation(p.position.x, p.position.y - 0.016, p.position.z));
  });
  group.add(bulbs, sockets);
  if (budget.detail > 0) {
    const curve = new CatmullRomCurve3(points.map(p => p.anchor));
    group.add(new Mesh(owner.own(new TubeGeometry(curve, Math.ceil(points.length * 1.4), 0.0025, 4, false)), fittings));
  }
  const practicals = Array.from({ length: budget.practicals }, (_, i) => {
    const p = points[Math.round((i + 0.5) / budget.practicals * (points.length - 1))];
    const light = owner.own(new PointLight(colorFor(p.color), 0.36, 0.52, 2));
    light.name = 'Fairy light spill ' + i;
    light.position.copy(p.position);
    group.add(light);
    return light;
  });
  return { group, uniforms, practicals, count: points.length };
}

export function ornamentsDebug(owner: ResourceManager, layout: DecorationLayout) {
  const geometry = owner.own(new SphereGeometry(1, 8, 5));
  const material = owner.own(new MeshStandardMaterial({ color: 0x70ffbb, emissive: 0x328962, wireframe: true }));
  const batch = owner.own(new InstancedMesh(geometry, material, layout.ornaments.length));
  const transform = new Object3D();
  layout.ornaments.forEach((entry, i) => {
    transform.position.copy(entry.position);
    transform.scale.setScalar(entry.attachment.clearance);
    transform.updateMatrix();
    batch.setMatrixAt(i, transform.matrix);
  });
  return batch;
}
