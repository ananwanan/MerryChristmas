import { Vector3 } from 'three';

function mix(bits: number) {
  bits = Math.imul(bits ^ (bits >>> 16), 0x21f0aaad);
  bits = Math.imul(bits ^ (bits >>> 15), 0x735a2d97);
  return (bits ^ (bits >>> 15)) >>> 0;
}

export class SeededRandom {
  private state: number;

  constructor(private readonly seed: number) { this.state = seed; }

  fork(key: number) { return new SeededRandom(mix(this.seed ^ mix(key))); }

  float() {
    this.state = (this.state + 0x9e3779b9) >>> 0;
    return mix(this.state) / 0x100000000;
  }

  range(min: number, max: number) { return min + (max - min) * this.float(); }
  integer(min: number, max: number) { return Math.floor(this.range(min, max + 1)); }

  centered() {
    return (this.float() + this.float() + this.float()) * (2 / 3) - 1;
  }

  vector(target: Vector3) {
    const y = this.range(-1, 1);
    const angle = this.range(0, Math.PI * 2);
    const radius = Math.sqrt(1 - y * y);
    return target.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
  }
}
