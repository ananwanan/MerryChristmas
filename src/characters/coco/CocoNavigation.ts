import { MathUtils, Vector3 } from 'three';
import type { DecorationSystem } from '../../scene/decorations/DecorationSystem';
import type { EnvironmentLayout } from '../../scene/environment/EnvironmentLayout';
import type { Settings } from '../../settings/SettingsManager';

type Interfaces = DecorationSystem['characterInterfaces'];
type Spot = { x: number; z: number };

export class CocoNavigation {
  private readonly gifts: Interfaces['giftBounds'];
  private readonly obstacles: { x: number; z: number; radius: number }[];
  readonly home = new Vector3();

  constructor(readonly layout: EnvironmentLayout, interfaces: Interfaces | undefined, private readonly settings: Readonly<Settings>) {
    this.gifts = settings.decorationsEnabled && settings.giftsEnabled ? interfaces?.giftBounds ?? [] : [];
    this.obstacles = [{ x: 0, z: 0, radius: .57 }];
    if (settings.decorationsEnabled && settings.propsEnabled) this.obstacles.push(
      { x: -1.38, z: 1.32, radius: .31 }, { x: -.94, z: 1.27, radius: .24 },
      { x: .88, z: 1.39, radius: .1 }, { x: -.14, z: 1.46, radius: .15 });
    if (settings.cottageEnabled) this.obstacles.push({ ...layout.cottage, radius: 3.7 });
    if (settings.lanternsEnabled) this.obstacles.push(...layout.lanterns.map(spot => ({ ...spot, radius: .29 })));
    const spawn = interfaces?.spawn ?? layout.characterSpawn;
    this.home.copy(this.near(spawn.x, spawn.z));
  }

  height(x: number, z: number) { return this.settings.terrainEnabled ? this.layout.terrain.heightAt(x, z) : 0; }

  clear(x: number, z: number) {
    const padding = .34;
    return Math.hypot(x, z) < 4.6 &&
      this.obstacles.every(o => (x-o.x)**2 + (z-o.z)**2 > (o.radius + padding)**2) &&
      this.gifts.every(({ bounds: b }) => x < b.min.x-padding || x > b.max.x+padding ||
        z < b.min.z-padding || z > b.max.z+padding);
  }

  near(x: number, z: number) {
    if (this.clear(x, z)) return new Vector3(x, this.height(x, z), z);
    for (let r = .14; r < 2.5; r += .14) for (let i = 0; i < 16; i++) {
      const px = x + r*Math.cos(i*Math.PI/8), pz = z + r*Math.sin(i*Math.PI/8);
      if (this.clear(px, pz)) return new Vector3(px, this.height(px, pz), pz);
    }
    return this.home.clone();
  }

  segment(a: Spot, b: Spot) {
    const steps = Math.ceil(Math.hypot(a.x-b.x, a.z-b.z)/.055);
    for (let i = 1; i <= steps; i++) {
      if (!this.clear(MathUtils.lerp(a.x,b.x,i/steps), MathUtils.lerp(a.z,b.z,i/steps))) return false;
    }
    return true;
  }

  route(from: Spot, to: Vector3) {
    if (this.segment(from, to)) return [to];
    const candidates = [this.home.clone(), ...this.layout.path.curve.getSpacedPoints(50)
      .filter(p => Math.hypot(p.x, p.z) < 4.6)];
    for (let radius = 1; radius <= 4; radius++) for (let i = 0; i < 24; i++) {
      candidates.push(new Vector3(radius*Math.cos(i*Math.PI/12),0,radius*Math.sin(i*Math.PI/12)));
    }
    const points = candidates.filter(p => this.clear(p.x,p.z));
    // A short visibility graph searches nearest destinations first.
    points.sort((a,b) => a.distanceToSquared(to)-b.distanceToSquared(to));
    const exits = points.filter(p => this.segment(p,to));
    for (const a of points) if (this.segment(from,a)) {
      if (exits.includes(a)) return [a,to];
      const b = exits.find(p => this.segment(a,p));
      if (b) return [a,b,to];
    }
    return [];
  }
}
