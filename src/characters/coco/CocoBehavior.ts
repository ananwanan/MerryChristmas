import { MathUtils, Vector3 } from 'three';
import { SeededRandom } from '../../scene/tree/SeededRandom';
import type { CocoNavigation } from './CocoNavigation';

export const cocoBehaviors = ['Idle', 'Sitting', 'LookingAround', 'WatchingSnow', 'WatchingLights', 'Walking',
  'Playing', 'InvestigatingGift', 'Greeting', 'Resting', 'Sleeping', 'WakingUp'] as const;
export type CocoState = typeof cocoBehaviors[number];
const idleChoices: readonly CocoState[] = ['Sitting', 'LookingAround', 'WatchingSnow', 'WatchingLights', 'Walking', 'Playing'];

export class CocoBehavior {
  state: CocoState = 'Sitting';
  readonly position = new Vector3();
  readonly look = new Vector3();
  yaw = -.21;
  time = 0;
  since = 0;
  travelled = 0;
  speed = 0;
  director = false;
  navigation?: CocoNavigation;
  private route: Vector3[] = [];
  private random: SeededRandom;
  private deadline = 4;
  private nextClick = 0;
  private nextGift = 0;
  private pending?: 'Sleeping' | 'InvestigatingGift';
  private readonly target = new Vector3();

  constructor(private readonly seed: number) { this.random = new SeededRandom(seed); }

  reset() {
    this.random = new SeededRandom(this.seed);
    this.time = this.since = this.travelled = this.speed = this.nextClick = this.nextGift = 0;
    this.yaw = -.21;
    this.route = [];
    this.pending = undefined;
    this.state = 'Sitting';
    this.deadline = this.random.range(3.5, 5.5);
    if (this.navigation) this.position.copy(this.navigation.home);
    this.look.copy(this.position);
    this.look.z += 1;
    this.look.y += .4;
  }

  enter(state: CocoState) {
    this.state = state;
    this.since = this.time;
    this.deadline = this.time + (state === 'Sleeping' ? this.random.range(14, 24) : this.random.range(2.6, 5.8));
  }

  moveTo(position: Vector3, following?: 'Sleeping' | 'InvestigatingGift') {
    const nav = this.navigation;
    if (!nav) return;
    this.route = nav.route(this.position, nav.near(position.x,position.z));
    this.pending = following;
    this.enter('Walking');
  }

  greet(position: Vector3) {
    if (this.director || this.time < this.nextClick) return false;
    this.nextClick = this.time + 2.4;
    this.route = [];
    this.pending = undefined;
    this.look.copy(position);
    this.enter(this.state === 'Sleeping' || this.state === 'Resting' ? 'WakingUp' : 'Greeting');
    return true;
  }

  gift(position: Vector3) {
    if (this.director || this.time < this.nextGift || this.position.distanceToSquared(position) > 9) return false;
    this.nextGift = this.time + 4;
    this.look.copy(position);
    this.moveTo(position, 'InvestigatingGift');
    return true;
  }

  step(dt: number, autonomous: boolean, snow: boolean, lights: boolean, fixedLook = false) {
    this.time += dt;
    this.speed = 0;
    const nav = this.navigation;
    if (!nav) return;
    const destination = this.route[0];
    if (destination) {
      const dx = destination.x-this.position.x, dz = destination.z-this.position.z;
      const distance = Math.hypot(dx,dz);
      const desired = Math.atan2(dx,dz);
      const angle = Math.atan2(Math.sin(desired-this.yaw),Math.cos(desired-this.yaw));
      this.yaw += MathUtils.clamp(angle,-2.9*dt,2.9*dt);
      const step = Math.min(distance,.33*dt*Math.max(0,Math.cos(angle))**4);
      if (distance < .012) this.route.shift();
      else if (step && nav.clear(this.position.x+dx/distance*step,this.position.z+dz/distance*step)) {
        this.position.x += dx/distance*step;
        this.position.z += dz/distance*step;
        this.speed = step / dt;
        this.travelled += step;
      } else if (step) this.route = [];
      if (!fixedLook && !this.pending) this.look.set(destination.x, this.position.y+.4, destination.z);
    } else if (this.state === 'Walking') {
      this.enter(this.pending === 'Sleeping' ? 'Resting' : this.pending ?? 'Idle');
      this.pending = undefined;
    }
    this.position.y = nav.height(this.position.x,this.position.z);
    if (this.director || destination || this.time < this.deadline) return;
    if (this.state === 'Resting') { this.enter('Sleeping'); return; }
    if (this.state === 'Sleeping') { this.enter('WakingUp'); return; }
    if (!autonomous) { this.enter('Sitting'); return; }

    if (this.time > 17 && this.random.float() < .24) {
      this.moveTo(nav.home, 'Sleeping');
      return;
    }
    const index = Math.floor(this.random.float()*idleChoices.length);
    let next = idleChoices[index];
    if (next === 'WatchingSnow' && !snow || (next === 'WatchingLights' || next === 'Playing') && !lights) next = 'LookingAround';
    if (next === 'Walking') {
      const angle = this.random.range(-Math.PI,Math.PI);
      this.moveTo(this.target.set(Math.sin(angle)*.85,0,Math.cos(angle)*.85).add(nav.home));
    } else this.enter(next);
  }

  approach(target: Vector3, dt: number) {
    const nav = this.navigation;
    const age = this.time - this.since;
    if (!nav || this.state!=='Playing' || age<.2 || age>1.25) return;
    const dx=target.x-this.position.x, dz=target.z-this.position.z;
    const distance=Math.hypot(dx,dz);
    if (distance<.42 || distance>2.15) return;
    const angle=Math.atan2(dx,dz)-this.yaw;
    const turn=Math.atan2(Math.sin(angle),Math.cos(angle));
    this.yaw+=MathUtils.clamp(turn,-2.6*dt,2.6*dt);
    const step=dt*.19*Math.max(0,Math.cos(turn))**6;
    const x=this.position.x+step*dx/distance, z=this.position.z+step*dz/distance;
    if (!nav.clear(x,z)) return;
    this.position.set(x,nav.height(x,z),z);
    this.travelled+=step;
    this.speed=step/dt;
  }
}
