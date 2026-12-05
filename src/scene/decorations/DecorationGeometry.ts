import {
  AdditiveBlending, BufferGeometry, CubicBezierCurve3, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, Mesh, MeshPhysicalMaterial,
  MeshStandardMaterial, Shape, Sprite, SpriteMaterial, Vector3,
} from 'three';
import type { ResourceManager } from '../../resources/ResourceManager';

export function snowflake(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const angle = i * Math.PI / 3;
    const a = Math.cos(angle), b = Math.sin(angle);
    ctx.moveTo(x, y);
    ctx.lineTo(x + a * radius, y + b * radius);
    for (const side of [-1, 1]) {
      ctx.moveTo(x + a * radius * 0.69, y + b * radius * 0.69);
      ctx.lineTo(x + Math.cos(angle + side * 0.43) * radius * 0.83, y + Math.sin(angle + side * 0.43) * radius * 0.83);
    }
  }
  ctx.stroke();
}

export function wrapping(owner: ResourceManager, size: number, base: string, motif: string, pattern: number) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(size / 128, size / 128);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = motif;
  ctx.fillStyle = motif;
  ctx.lineWidth = 0.85;
  if (pattern === 1) {
    for (let x = -128; x < 128; x += 16) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 128, 128);
      ctx.stroke();
    }
  } else {
    for (let x = 8; x < 128; x += 16) for (let y = 8; y < 128; y += 16) {
      snowflake(ctx, x, y, (x + y) % 32 === 0 ? 4 : 6);
      ctx.fillRect(x + 8, y + 8, 1, 1);
    }
  }
  for (let i = 0; i < 128; i++) {
    ctx.fillStyle = i % 2 ? '#ffffff08' : '#00000012';
    ctx.fillRect(0, i, 128, 0.45);
  }
  const texture = owner.canvasTexture(canvas, true);
  texture.anisotropy = 4;
  return texture;
}

export function beveledRectangle(width: number, height: number, depth: number, bevel: number, segments: number) {
  const shape = new Shape();
  shape.moveTo(-width / 2, -height / 2);
  shape.lineTo(width / 2, -height / 2);
  shape.lineTo(width / 2, height / 2);
  shape.lineTo(-width / 2, height / 2);
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape, { depth: depth - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelSegments: segments });
  geometry.translate(0, 0, -(depth - bevel * 2) / 2);
  const uv = geometry.getAttribute('uv');
  const { position, normal } = geometry.attributes;
  for (let i = 0; i < uv.count; i += 3) {
    const nx = Math.abs(normal.getX(i)), ny = Math.abs(normal.getY(i)), nz = Math.abs(normal.getZ(i));
    for (let j = i; j < i + 3; j++) {
      const u = nx > Math.max(ny, nz) ? position.getZ(j) : position.getX(j);
      const v = ny > Math.max(nx, nz) ? position.getZ(j) : position.getY(j);
      uv.setXY(j, 0.5 + u * 1.65, 0.5 + v * 1.65);
    }
  }
  geometry.clearGroups();
  return geometry;
}

export function ribbon(curve: CubicBezierCurve3, width: number, segments: number, tapered = false) {
  const positions: number[] = [], uv: number[] = [], indices: number[] = [];
  const p = new Vector3(), tangent = new Vector3(), side = new Vector3();
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    curve.getPoint(t, p);
    curve.getTangent(t, tangent);
    side.set(0, 0, 1).addScaledVector(tangent, -tangent.z).normalize();
    const half = width * 0.5 * (tapered ? 1 - t * 0.42 : 0.62 + Math.sin(Math.PI * t) * 0.38);
    positions.push(...p.clone().addScaledVector(side, -half).toArray(), ...p.clone().addScaledVector(side, half).toArray());
    uv.push(0, t, 1, t);
    if (i > 0) {
      const a = 2 * (i - 1);
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  return geometry;
}

export function satin(color: number) {
  return new MeshPhysicalMaterial({ color, metalness: 0.28, roughness: 0.29, sheen: 0.75,
    sheenColor: 0xffdca2, sheenRoughness: 0.4, side: DoubleSide });
}

export function star(owner: ResourceManager, detail: number) {
  const size = 0.235;
  const points = Array.from({ length: 10 }, (_, i) => {
    const angle = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? size * 0.46 : size;
    return new Vector3(Math.cos(angle) * r, Math.sin(angle) * r, 0);
  });
  const shape = new Shape();
  points.forEach((p, i) => i === 0 ? shape.moveTo(p.x, p.y) : shape.lineTo(p.x, p.y));
  shape.closePath();
  const rim = owner.own(new ExtrudeGeometry(shape, { depth: 0.043, bevelThickness: 0.013,
    bevelSize: 0.012, bevelSegments: detail, steps: 1 }));
  rim.translate(0, 0, -0.0215);
  rim.clearGroups();
  const frame = new Mesh(rim, owner.own(new MeshStandardMaterial({ color: 0xce8833, metalness: 0.78, roughness: 0.24 })));
  const faces: number[] = [];
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 10; i++) {
      const a = points[sign > 0 ? i : (i + 1) % 10], b = points[sign > 0 ? (i + 1) % 10 : i];
      faces.push(0, 0, sign * 0.090, a.x * 0.95, a.y * 0.95, sign * 0.023, b.x * 0.95, b.y * 0.95, sign * 0.023);
    }
  }
  const facets = owner.own(new BufferGeometry());
  facets.setAttribute('position', new Float32BufferAttribute(faces, 3));
  facets.computeVertexNormals();
  const gold = owner.own(new MeshPhysicalMaterial({ color: 0xe8ad4d, metalness: 0.65, roughness: 0.29,
    clearcoat: 0.42, emissive: 0xff962c, emissiveIntensity: 0.52 }));
  frame.add(new Mesh(facets, gold));
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const fill = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  fill.addColorStop(0, '#fff4d0');
  fill.addColorStop(0.16, '#ffd790b0');
  fill.addColorStop(1, '#e99d3500');
  ctx.fillStyle = fill;
  for (const [x, y] of [[31, 3], [3, 22]]) {
    ctx.beginPath();
    ctx.moveTo(32 - x, 32);
    ctx.lineTo(32, 32 - y);
    ctx.lineTo(32 + x, 32);
    ctx.lineTo(32, 32 + y);
    ctx.fill();
  }
  const flare = new Sprite(owner.own(new SpriteMaterial({ map: owner.canvasTexture(canvas, true),
    blending: AdditiveBlending, transparent: true, depthWrite: false })));
  flare.position.set(-0.026, 0.022, 0.084);
  flare.scale.setScalar(0.17);
  frame.add(flare);
  return { frame, gold, flare };
}
