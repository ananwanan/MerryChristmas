import { Box3, Box3Helper, Group, Mesh, Vector3, type Camera, type Scene } from 'three';
import type { CameraProfile } from '../../camera/CameraManager';
import type { RibbonPath } from '../../particles/RibbonPath';
import type { Settings } from '../../settings/SettingsManager';
import type { DecorationSystem } from '../../scene/decorations/DecorationSystem';
import type { WinterEnvironment } from '../../scene/environment/WinterEnvironment';
import { CocoAnimation } from './CocoAnimation';
import { CocoBehavior, cocoBehaviors, type CocoState } from './CocoBehavior';
import { loadCoco, type CocoModel } from './CocoModel';
import { CocoNavigation } from './CocoNavigation';

export const cocoCameras = {
  'coco-overview':'Coco Overview', 'coco-portrait':'Coco Portrait', 'coco-eye':'Coco Eye Close-up',
  'coco-paws':'Coco Paws', 'coco-sleeping':'Coco Sleeping', 'coco-gifts':'Coco and Gifts',
  'coco-tree':'Coco and Christmas Tree',
};

const tick = 1/30;
const budgets = { Low:0, Medium:650, High:2600, Ultra:5400 };

export class CocoCharacter {
  private settings?: Readonly<Settings>;
  private decoration?: DecorationSystem;
  private behavior = new CocoBehavior(0);
  private asset?: CocoModel;
  private animation?: CocoAnimation;
  private unregister?: () => void;
  private abort?: AbortController;
  private pending?: Promise<void>;
  private key?: string;
  private lost = false;
  private time?: number;
  private simulated = 0;
  private cost = 0;
  private enabled = true;
  private manualLook = false;
  private ribbon?: RibbonPath;
  readonly events = new EventTarget();
  private status = 'Off';
  private readonly bounds = new Box3Helper(new Box3(new Vector3(-.16,0,-.36),new Vector3(.16,.55,.33)),0xffd185);
  private readonly debugFrame = new Group();
  private readonly scratch = new Vector3();

  constructor(private readonly scene: Scene, private readonly environment: WinterEnvironment, private readonly redraw: () => void) {
    this.debugFrame.add(this.bounds);
    this.debugFrame.visible = false;
    scene.add(this.debugFrame);
  }

  get ready() { return this.pending ?? Promise.resolve(); }
  get visible() { return !!this.asset?.root.visible; }
  get audioPosition() { return this.visible ? this.behavior.position : undefined; }
  get sleeping() { return this.behavior.state === 'Sleeping'; }
  get continuous() { return this.visible && !!this.settings?.cocoAnimationEnabled; }

  configure(settings: Readonly<Settings>, decoration?: DecorationSystem) {
    const previous = this.settings;
    const layout = this.environment.layout;
    const oldNavigation = this.behavior.navigation;
    const reset = !previous || previous.cocoSeed !== settings.cocoSeed;
    if (reset) this.behavior = new CocoBehavior(settings.cocoSeed);
    this.settings = settings;
    if (layout && (reset || layout !== oldNavigation?.layout || this.decoration?.layout !== decoration?.layout ||
      previous?.giftsEnabled !== settings.giftsEnabled || previous?.propsEnabled !== settings.propsEnabled ||
      previous?.decorationsEnabled !== settings.decorationsEnabled || previous?.terrainEnabled !== settings.terrainEnabled ||
      previous?.cottageEnabled !== settings.cottageEnabled || previous?.lanternsEnabled !== settings.lanternsEnabled)) {
      const nav = new CocoNavigation(layout,decoration?.characterInterfaces,settings);
      this.behavior.navigation = nav;
      if (reset || !oldNavigation) this.seek(this.time ?? 0);
      else if (!nav.clear(this.behavior.position.x,this.behavior.position.z)) {
        const { x,z } = this.behavior.position;
        this.behavior.position.copy(nav.near(x,z));
        this.behavior.moveTo(nav.home);
      }
    }
    this.decoration = decoration;
    this.sync();
  }

  private sync() {
    const settings = this.settings;
    if (!settings || this.lost || !settings.environmentEnabled || !settings.cocoEnabled || !this.enabled || !this.behavior.navigation) {
      this.release();
      this.status = 'Off';
      return;
    }
    const key = settings.quality + ':' + settings.cocoAppearance;
    if (key !== this.key) {
      this.abort?.abort();
      const abort = this.abort = new AbortController();
      this.key = key;
      this.status = 'Loading';
      const load = loadCoco(settings.quality==='Low',budgets[settings.quality],settings.cocoAppearance,abort.signal);
      this.pending = load.then(asset => {
        if (abort.signal.aborted) { asset.dispose(); return; }
        this.removeAsset();
        this.asset = asset;
        this.animation = new CocoAnimation(asset);
        this.scene.add(asset.root,asset.mat,asset.skeleton);
        this.status = asset.source;
        this.updateGraphics();
        this.mountPickable();
        this.animate(1);
        this.redraw();
      }).catch(error => {
        if (abort.signal.aborted) return;
        this.status = 'Load failed';
        console.warn('Coco could not load',error);
        this.redraw();
      });
    }
    this.updateGraphics();
    this.mountPickable();
  }

  private updateGraphics() {
    const model = this.asset, settings = this.settings, nav = this.behavior.navigation;
    if (!model || !settings || !nav) return;
    model.root.visible = model.mat.visible = settings.renderView==='beauty';
    model.mat.position.copy(nav.home);
    model.mat.position.y += .011;
    model.mat.rotation.y = -.21;
    this.debugFrame.visible = model.root.visible && settings.debug && settings.cocoDebugBounds;
    model.configure(settings.cocoFurEnabled && settings.quality!=='Low',settings.quality!=='Low',
      settings.debug && settings.cocoDebugSkeleton);
  }

  private mountPickable() {
    const active = this.visible && this.settings?.cocoInteractionEnabled;
    if (active && !this.unregister) this.unregister = this.environment.registerPickable(this.asset!.pickTarget);
    else if (!active && this.unregister) { this.unregister(); this.unregister = undefined; }
  }

  private advance(dt: number, notify = false) {
    const s = this.settings!;
    const previous = this.behavior.state;
    this.behavior.step(dt,s.cocoAutonomousBehavior,s.particlesEnabled && s.snowEnabled,
      s.particlesEnabled && (s.sparklesEnabled || s.magicRibbonEnabled),this.manualLook);
    if (this.ribbon && this.behavior.state==='Playing') {
      this.behavior.approach(this.ribbon.point(this.ribbonProgress(),this.scratch),dt);
    }
    if (notify && previous !== this.behavior.state) {
      this.events.dispatchEvent(new CustomEvent('behavior', { detail:{ previous, state:this.behavior.state } }));
      if (this.behavior.state==='Sleeping') this.events.dispatchEvent(new Event('purr'));
    }
  }

  seek(time: number) {
    if (!Number.isFinite(time) || time < 0 || !this.settings) return;
    this.time = time;
    this.simulated = time;
    if (!this.behavior.director) {
      this.behavior.reset();
      this.manualLook = false;
      if (this.settings.cocoAnimationEnabled) {
        // Keep very long production sessions seekable without replaying hours on the main thread.
        const replay = time % 600;
        for (let i=0;i<Math.floor(replay/tick);i++) this.advance(tick);
      }
    } else {
      this.behavior.time = time;
      this.behavior.since = 0;
    }
    this.updateLook();
    this.animation?.reset();
    this.animate(1);
  }

  update(elapsed: number, camera?: Camera, ribbon?: RibbonPath) {
    if (!this.settings || !this.behavior.navigation || this.lost) return;
    if (!this.settings.cocoEnabled || !this.enabled || !this.settings.environmentEnabled) {
      this.time = this.simulated = elapsed;
      return;
    }
    this.ribbon = ribbon;
    if (this.time === undefined || elapsed < this.time || elapsed-this.time > .25) this.seek(elapsed);
    const dt = Math.max(0,elapsed-(this.time ?? elapsed));
    this.time = elapsed;
    if (this.settings.cocoAnimationEnabled) {
      while (this.simulated+tick <= elapsed+1e-7) {
        this.advance(tick,true);
        this.simulated += tick;
      }
    } else this.simulated = elapsed;
    this.updateLook();
    const b = this.behavior;
    if (camera && this.asset) {
      const near = camera.position.distanceToSquared(b.position)<70;
      if (this.asset.fur) this.asset.fur.visible = this.settings.cocoFurEnabled && near;
      this.asset.whiskers.visible = this.settings.quality!=='Low' || near;
    }
    this.animate(dt);
  }

  private updateLook() {
    const b = this.behavior;
    if (!this.manualLook) {
      if (b.state==='WatchingSnow') {
        b.look.copy(b.position).add(this.scratch.set(.32+Math.sin(b.time*1.4)*.16,.79+Math.cos(b.time*1.2)*.11,.49));
      } else if ((b.state==='WatchingLights' || b.state==='Playing') && this.ribbon) {
        this.ribbon.point(this.ribbonProgress(),b.look);
      } else if (b.state!=='Greeting' && b.state!=='InvestigatingGift' && b.state!=='Walking') {
        b.look.set(b.position.x+Math.sin(b.yaw),b.position.y+.43,b.position.z+Math.cos(b.yaw));
      }
    }
  }

  private ribbonProgress() { return .075+.023*Math.sin(this.behavior.time*1.7*(this.settings?.particleSpeed ?? 1)); }

  private animate(dt: number) {
    const settings = this.settings;
    if (!this.visible || !settings) return;
    const before = performance.now();
    this.animation?.pose(this.behavior,dt,settings.cocoAnimationEnabled,settings.windStrength,settings.keyIntensity);
    this.debugFrame.position.copy(this.behavior.position);
    this.debugFrame.rotation.y = this.behavior.yaw;
    this.cost = performance.now()-before;
  }

  click(camera: Camera) {
    return this.visible && this.settings?.cocoInteractionEnabled && this.behavior.greet(camera.position);
  }

  gift(event: { opened: boolean; position: Vector3 }) {
    return this.visible && this.settings?.cocoInteractionEnabled && event.opened && this.behavior.gift(event.position);
  }

  setEnabled(value: boolean) { this.enabled = value; this.sync(); this.redraw(); }
  setDirectorMode(value: boolean) { this.behavior.director = value; if (!value) this.manualLook = false; }
  sampleFilm(time: number, lie: number, reach: number, gift?: Vector3, camera?: Camera) {
    const b = this.behavior;
    const settings = this.settings;
    if (!b.navigation || !settings || !this.visible) return;
    b.director = true;
    b.position.copy(b.navigation.home);
    b.time = time;
    b.since = 0;
    b.speed = b.travelled = 0;
    b.yaw = -.21;
    b.state = lie > .95 ? 'Sleeping' : 'WatchingLights';
    b.look.copy(b.position).add(this.scratch.set(.09 + .13 * Math.sin(time * .64), .59, .82));
    if (gift) b.look.lerp(gift, Math.max(0, 1 - Math.abs(time - 72) / 5));
    this.animation?.pose(b, 0, settings.cocoAnimationEnabled, settings.windStrength, settings.keyIntensity, { lie, reach });
    if (camera && this.asset?.fur) this.asset.fur.visible = settings.cocoFurEnabled && camera.position.distanceToSquared(b.position) < 70;
  }
  setTarget(target: Vector3) { if (target.toArray().every(Number.isFinite)) { this.behavior.moveTo(target); this.redraw(); } }
  setLookTarget(target: Vector3) {
    if (!target.toArray().every(Number.isFinite)) return;
    this.behavior.look.copy(target);
    this.manualLook = true;
    this.redraw();
  }
  requestBehavior(state: string) {
    if (!cocoBehaviors.includes(state as CocoState)) return false;
    this.behavior.enter(state as CocoState);
    this.updateLook();
    this.animate(1);
    this.redraw();
    return true;
  }
  getWorldPosition() { return this.behavior.position.clone(); }
  getFocusPosition() {
    return this.asset?.bone('Head').getWorldPosition(new Vector3()) ?? this.getWorldPosition().add(new Vector3(0,.4,0));
  }

  camera(profile: CameraProfile) {
    if (!this.settings?.cocoEnabled || !this.settings.environmentEnabled || !this.behavior.navigation) return profile;
    const presets = { ...profile.presets };
    const home = this.behavior.navigation.home;
    const pose = (id: keyof typeof cocoCameras, offset: number[], direction: number[], distance: number) => {
      presets[id] = { target: home.clone().add(new Vector3().fromArray(offset)),
        direction: new Vector3().fromArray(direction).normalize(), focusScale:1,
        distance: aspect => distance*Math.max(1,.67/aspect) };
    };
    pose('coco-overview',[0,.24,.02],[.52,.24,1],1.58);
    pose('coco-portrait',[-.019,.397,.224],[.26,.13,1],.79);
    pose('coco-eye',[-.036,.454,.269],[-.13,.09,1],.286);
    pose('coco-paws',[-.04,.098,.20],[-.28,.105,1],.48);
    pose('coco-sleeping',[.06,.125,.015],[-.84,.79,1],1.45);
    pose('coco-gifts',[-.6,.23,-.37],[.55,.28,1],2.52);
    pose('coco-tree',[-.8,1.77,-.86],[.17,.08,1],8.4);
    return { ...profile, presets, avoidObstacles: (position: Vector3) => {
      profile.avoidObstacles?.(position);
      const cat = this.audioPosition;
      if (cat && position.y < cat.y + .62 && Math.hypot(position.x - cat.x, position.z - cat.z) < .38) {
        position.y = cat.y + .62;
      }
    }, constrain: (position: Vector3, preset: string) => {
      const y = position.y;
      profile.constrain?.(position,preset);
      if (preset.startsWith('coco-') && position.distanceToSquared(home) < 2.8 && Math.abs(position.y-y)<.33) {
        position.y = Math.max(y,this.behavior.navigation!.height(position.x,position.z)+.071);
      }
    } };
  }

  get statistics() {
    let draws = 0, triangles = 0;
    this.asset?.root.traverseVisible(object => {
      if (object instanceof Mesh && object.material.visible) {
        draws++;
        triangles += (object.geometry.index?.count ?? object.geometry.attributes.position.count)/3;
      }
    });
    return { draws, triangles, visible:this.visible, source:this.status, state:this.behavior.state, time:this.behavior.time,
      position:this.behavior.position.toArray(), speed:this.behavior.speed,
      bones:this.asset?.bones.size ?? 0, cards:this.asset?.fur?.visible ? (this.asset.fur.geometry.attributes.position.count/3) : 0,
      lod:this.settings?.quality ?? 'N/A', animationMs:this.cost, pickables:Number(!!this.unregister) };
  }

  private removeAsset() {
    this.unregister?.();
    this.unregister = undefined;
    this.asset?.dispose();
    this.asset = this.animation = undefined;
  }

  release() {
    this.abort?.abort();
    this.abort = this.pending = this.key = undefined;
    this.removeAsset();
    this.debugFrame.visible = false;
  }
  releaseGraphics() { this.lost = true; this.release(); }
  restore() { this.lost = false; this.sync(); }
  dispose() { this.releaseGraphics(); this.debugFrame.removeFromParent(); this.bounds.dispose(); }
}
