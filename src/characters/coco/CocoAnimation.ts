import { MathUtils, Vector3 } from 'three';
import type { CocoBehavior } from './CocoBehavior';
import type { CocoModel } from './CocoModel';

const legs = ['FrontL','FrontR','HindL','HindR'];
const tau = 2*Math.PI;

export class CocoAnimation {
  private sit = 1;
  private lie = 0;
  private reach = 0;
  private pitch = 0;
  private yaw = 0;
  private readonly target = new Vector3();
  private readonly ground = new Vector3();
  private readonly local = new Vector3();
  private readonly arrays = legs.map(() => ({ base:0, bend:0, a:0, b:0 }));
  private readonly upper;
  private readonly lower;
  private readonly paws;
  private readonly tail;
  private readonly pelvisHeight;

  constructor(private readonly model: CocoModel) {
    this.upper = legs.map(leg => model.bone(leg+'Upper'));
    this.lower = legs.map(leg => model.bone(leg+'Lower'));
    this.paws = legs.map(leg => model.bone(leg+'Paw'));
    this.tail = Array.from({ length:6 }, (_,i) => model.bone('Tail'+(i+1)));
    this.pelvisHeight = model.bone('Pelvis').position.y;
    for (let i=0;i<legs.length;i++) {
      const lower=this.lower[i].position, paw=this.paws[i].position;
      const base=Math.atan2(lower.z,-lower.y);
      const bend=Math.atan2(paw.z,-paw.y)-base;
      this.arrays[i] = { base,bend,a:Math.hypot(lower.z,lower.y),b:Math.hypot(paw.z,paw.y) };
    }
  }

  reset() { this.sit=1; this.lie=this.reach=this.pitch=this.yaw=0; }

  pose(behavior: CocoBehavior, dt: number, motion: boolean, wind: number, brightness: number,
    film?: { lie: number; reach: number }) {
    const model = this.model, root = model.root;
    const { state, time, since, speed, travelled, navigation } = behavior;
    const t = motion ? time : 0;
    const age = Math.max(0,time-since);
    const sitting = ['Sitting','LookingAround','WatchingSnow','WatchingLights','Greeting','InvestigatingGift'].includes(state);
    const lying = state==='Resting' || state==='Sleeping';
    const reaching = motion && (state==='Playing' || state==='WatchingSnow' || state==='InvestigatingGift')
      ? Math.sin(Math.PI*MathUtils.smoothstep(age,1,2.65)) : 0;
    this.sit = film ? 1 - film.lie : MathUtils.damp(this.sit,Number(sitting),5,dt);
    this.lie = film?.lie ?? MathUtils.damp(this.lie,Number(lying),3.4,dt);
    this.reach = film?.reach ?? MathUtils.damp(this.reach,reaching,7,dt);
    const sit = this.sit, lie = this.lie;
    model.model.position.y = 0;
    root.position.copy(behavior.position);
    const roll = lie*.86;
    root.rotation.set(0,behavior.yaw,-roll,'YXZ');
    const cushion = 1-MathUtils.smoothstep(root.position.distanceTo(model.mat.position),.12,.43);
    const shadowHeight = .008+cushion*.056;
    model.shadow.position.set(-Math.sin(roll)*shadowHeight,Math.cos(roll)*shadowHeight,0);
    model.shadow.rotation.set(-Math.PI/2,0,roll,'ZYX');
    const pelvis = model.bone('Pelvis');
    pelvis.position.y = this.pelvisHeight - .147*sit-.173*lie+cushion*.052;
    pelvis.rotation.x = -.55*sit+.02*lie;
    const breath = Math.sin(t*(lying ? 1.44 : 2.71))*.009;
    model.bone('Spine').rotation.set(breath+.025*sit,.12*lie,0);
    model.bone('Chest').rotation.set(-.03*sit+.09*lie+breath,.10*lie,0);
    model.bone('Neck').rotation.x = .075*sit+.11*lie;
    model.bone('Neck').rotation.z = -.11*lie;

    const head = model.bone('Head');
    root.updateWorldMatrix(true,true);
    this.target.copy(behavior.look);
    this.target.sub(head.getWorldPosition(this.local));
    const horizontal = Math.hypot(this.target.x,this.target.z);
    const desiredYaw = Math.atan2(this.target.x,this.target.z)-behavior.yaw;
    const lookYaw = MathUtils.clamp(Math.atan2(Math.sin(desiredYaw),Math.cos(desiredYaw)),-.78,.78);
    const lookPitch = MathUtils.clamp(-Math.atan2(this.target.y,Math.max(.07,horizontal)),-.5,.26);
    this.pitch = film ? lookPitch : MathUtils.damp(this.pitch,lookPitch,8,dt);
    this.yaw = film ? lookYaw : MathUtils.damp(this.yaw,lookYaw,8,dt);
    const stretch = state==='WakingUp' ? Math.sin(Math.PI*MathUtils.smoothstep(age,0,2.1)) : 0;
    head.rotation.set(this.pitch*(1-lie)+.32*sit+.14*lie+.18*stretch,
      (this.yaw+(state==='LookingAround' ? .33*Math.sin(age*2) : 0))*(1-lie),
      .48*lie + (state==='Greeting' ? Math.sin(age*2)*.075 : 0));

    for (let i=0;i<2;i++) {
      const ear = model.bone(i===0 ? 'Ear_L' : 'Ear_R');
      const twitch = Math.max(0,Math.sin(t*1.94+i*1.9))**20;
      ear.rotation.y = (i===0 ? 1 : -1)*(.10*twitch+.16*this.yaw);
      ear.rotation.z = .10*twitch;
      const blinkTime = (t+.24+(Math.sin(t*.23)*.51))%4.8;
      const blink = Math.max(0,1-Math.abs(blinkTime-3.67)/.11);
      const slow = state==='Greeting' ? Math.sin(Math.PI*MathUtils.smoothstep(age,.18,1.9)) : 0;
      const open = Math.max(0,.95-Math.max(lie,blink,slow*.95));
      const pupil = .0048+.004*(1-MathUtils.clamp(brightness/3,0,1)) + .001*(state==='Playing' ? 1 : 0);
      model.eyes[i].pose(open,this.pitch*.17,this.yaw*.15,pupil);
    }

    model.whiskers.rotation.y = Math.sin(t*4.1)*wind*.017 + this.reach*.045;
    for (let i=0;i<this.tail.length;i++) {
      const phase = t*2.1-i*.39;
      const sway = 1 - .72 * lie;
      this.tail[i].rotation.set(.042*Math.cos(phase)*sway+.067*sit-.075*lie,
        .13*Math.sin(phase)*sway+.085*sit+.21*lie,.034*Math.sin(phase)*sway);
    }
    root.updateWorldMatrix(true,true);
    for (let i=0;i<legs.length;i++) {
      const upper = this.upper[i], lower = this.lower[i], paw = this.paws[i];
      const { base,bend,a,b } = this.arrays[i];
      const walk = MathUtils.smoothstep(speed,.009,.22)*(1-lie);
      const phase = travelled/.152*tau + [0,Math.PI,Math.PI*.52,Math.PI*1.52][i];
      const stride = -.038*Math.cos(phase)*walk;
      const lift = .032*Math.max(0,Math.sin(phase))*walk;
      const action = i===0 ? this.reach : 0;
      const front = i<2;
      const ankleHeight = front ? .041 : .078-.019*sit;
      const forepawReach = front ? .039*lie : -.025*lie;
      this.ground.set(upper.position.x,0,(front ? .131-.019*sit : -.195+.068*sit)+stride);
      root.localToWorld(this.ground);
      this.ground.y = (navigation?.height(this.ground.x,this.ground.z) ?? behavior.position.y)
        + cushion*.050 + ankleHeight + lift + action*.108;
      const reach = .10*action+.085*stretch+forepawReach;
      this.ground.z += Math.cos(behavior.yaw)*reach;
      this.ground.x += Math.sin(behavior.yaw)*reach;
      upper.parent!.worldToLocal(this.ground).sub(upper.position);
      const down = -this.ground.y, forward = this.ground.z;
      const length = MathUtils.clamp(Math.hypot(down,forward),Math.abs(a-b)+.001,a+b-.001);
      const turn = Math.sign(bend)*Math.acos(MathUtils.clamp((length**2-a*a-b*b)/(2*a*b),-1,1));
      const angle = Math.atan2(forward,down)-Math.atan2(b*Math.sin(turn),a+b*Math.cos(turn));
      upper.rotation.x = base-angle;
      lower.rotation.x = bend-turn;
      const torsoPitch = pelvis.rotation.x + (i<2 ? model.bone('Spine').rotation.x + model.bone('Chest').rotation.x : 0);
      paw.rotation.x = -(torsoPitch+upper.rotation.x+lower.rotation.x) + action*.75 + lie*.27 - (front ? 0 : .32*sit);
    }
    if (lie < .60) {
      root.updateWorldMatrix(true,true);
      let clearance = Infinity;
      for (let i=0;i<model.feet.length;i++) {
        if (i===0 && this.reach>.05) continue;
        model.feet[i].getWorldPosition(this.ground);
        const floor = navigation?.height(this.ground.x,this.ground.z) ?? behavior.position.y;
        const height = floor + cushion*.052;
        clearance = Math.min(clearance,this.ground.y-height);
      }
      const contact = 1 - MathUtils.smoothstep(lie, .10, .60);
      model.model.position.y = -MathUtils.clamp(clearance,-.022,.065) * contact;
    }
  }
}
