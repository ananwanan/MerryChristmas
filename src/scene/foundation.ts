import { ExtrudeGeometry, Shape } from 'three';

export function createStarGeometry() {
  const outline = new Shape();
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 === 0 ? 1 : 0.46;
    const angle = Math.PI / 2 + i * Math.PI / 5;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) outline.moveTo(x, y);
    else outline.lineTo(x, y);
  }
  outline.closePath();
  const geometry = new ExtrudeGeometry(outline, {
    depth: 0.18, bevelThickness: 0.07, bevelSize: 0.07, bevelSegments: 3,
  });
  geometry.translate(0, 0, -0.09);
  return geometry;
}
