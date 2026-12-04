import { MathUtils } from 'three';

/** Periodic value noise with smooth derivatives across tile boundaries. */
export function tileNoise(seed: number, columns: number, rows: number) {
  const values = new Float32Array(columns * rows);
  let state = seed >>> 0;
  for (let i = 0; i < values.length; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    values[i] = state / 4294967296;
  }
  return (u: number, v: number) => {
    const x = MathUtils.euclideanModulo(u, 1) * columns;
    const y = MathUtils.euclideanModulo(v, 1) * rows;
    const ix = Math.floor(x), iy = Math.floor(y);
    const nextX = (ix + 1) % columns, nextY = (iy + 1) % rows;
    const sx = MathUtils.smoothstep(x - ix, 0, 1), sy = MathUtils.smoothstep(y - iy, 0, 1);
    return MathUtils.lerp(MathUtils.lerp(values[iy * columns + ix], values[iy * columns + nextX], sx),
      MathUtils.lerp(values[nextY * columns + ix], values[nextY * columns + nextX], sx), sy);
  };
}

export function surfacePixels(width: number, height: number, sample: (u: number, v: number) => readonly number[]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const [r, g, b] = sample((x + 0.5) / width, (y + 0.5) / height);
    data.set([r, g, b, 255], (y * width + x) * 4);
  }
  return new Uint8Array(data.buffer);
}
