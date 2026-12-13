import {
  Box3Helper, BufferGeometry, Color, CylinderGeometry, Line, LineBasicMaterial, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, PlaneGeometry,
  Points, PointsMaterial, Raycaster, Vector2, Vector3, type Camera, type Object3D,
} from 'three';
import type { CameraProfile } from '../../camera/CameraManager';
import { ResourceManager } from '../../resources/ResourceManager';
import { defaults } from '../../personalization/schema';
import { qualityPresets } from '../../settings/QualityPreset';
import type { Settings } from '../../settings/SettingsManager';
import type { WinterEnvironment } from '../environment/WinterEnvironment';
import { SeededRandom } from '../tree/SeededRandom';
import type { TreeModel } from '../tree/TreeModel';
import { star } from './DecorationGeometry';
import { DecorationLayout } from './DecorationLayout';
import { lightAnimations } from './DecorationTheme';
import { GiftGraphics, giftDuration, giftMaterials, giftProgress, snowman, type GiftState } from './Gifts';
import { christmasProps } from './Props';
import { fairyLights, ornaments, ornamentsDebug } from './TreeDecorations';

export const decorationCameras: Record<string, string> = {
  decorated: 'Decorated Tree Overview', ornament: 'Ornament Macro', gold: 'Gold Ornament',
  glass: 'Glass Ornament', silver: 'Silver Reflection', pattern: 'Snowflake Ornament', lights: 'Fairy Light Detail',
  'star-front': 'Star Front', 'star-side': 'Star Side', 'star-back': 'Star Back', gifts: 'Gift Overview',
  ribbon: 'Ribbon Macro', 'open-gift': 'Open Gift', snowman: 'Snowman', props: 'Christmas Props',
};

export class DecorationSystem {
  private readonly owner = new ResourceManager();
  readonly treeGroup = new Group();
  readonly groundGroup = new Group();
  readonly layout: DecorationLayout;
  readonly buildMs: number;
  private readonly ornaments;
  private readonly bulbs;
  private readonly top;
  private readonly gifts = new Map<string, GiftGraphics>();
  private readonly states = new Map<string, GiftState>();
  private readonly props = new Group();
  private readonly ray = new Raycaster();
  private readonly pointer = new Vector2();
  private readonly sparkles;
  private debug?: ResourceManager;
  private readonly bearing = new Vector3();
  private readonly card = new Group();
  private readonly cardPage = new Group();
  private readonly snowmanPosition = new Vector3(-1.38, 0, 1.32);
  private readonly giftCount;
  private readonly supported = new Set<string>();
  private settings: Readonly<Settings>;
  private time = 0;
  private sequence = 1;
  private lastGift?: string;
  private hovered?: string;
  private unregister: (() => void)[] = [];
  private readonly particleCapacity: number;
  private blessing = defaults.gifts[0].body;

  constructor(tree: TreeModel, private readonly environment: WinterEnvironment | undefined, settings: Readonly<Settings>,
    previous?: DecorationSystem) {
    this.settings = settings;
    const start = performance.now();
    const q = qualityPresets[settings.quality].decorations;
    try {
      this.layout = previous && previous.key === DecorationSystem.key(tree, environment, settings) ? previous.layout :
        new DecorationLayout(tree, settings.decorationSeed, settings.decorationTheme, environment?.layout);
      this.key = DecorationSystem.key(tree, environment, settings);
      this.ornaments = ornaments(this.owner, this.layout, q);
      this.bulbs = fairyLights(this.owner, this.layout, q, settings.bulbTheme || settings.decorationTheme);
      this.top = star(this.owner, q.detail);
      this.top.frame.position.copy(this.layout.star).add(new Vector3(0, 0.19, 0));
      this.top.frame.rotation.y = -0.24;
      const mount = new Mesh(this.owner.own(new CylinderGeometry(0.031, 0.018, 0.24, 12)), this.top.frame.material);
      mount.position.y = -0.15;
      this.top.frame.add(mount);
      this.treeGroup.add(this.ornaments, this.bulbs.group, this.top.frame);
      const papers = giftMaterials(this.owner, q.texture);
      for (const placement of this.layout.gifts) {
        if (placement.support) this.supported.add(placement.support);
        const { paper, band } = papers[Number(placement.id.slice(5)) % papers.length];
        const gift = new GiftGraphics(this.owner, placement, paper, band, q.detail);
        this.groundGroup.add(gift.group);
        this.gifts.set(placement.id, gift);
        const state = previous?.states.get(placement.id);
        this.states.set(placement.id, state ? { ...state } : { from: 0, target: 0, since: 0 });
      }
      this.giftCount = this.gifts.size;
      if (environment?.layout) {
        const height = (x: number, z: number) => environment.layout!.terrain.heightAt(x, z);
        const figure = snowman(this.owner, q.detail);
        this.snowmanPosition.y = height(this.snowmanPosition.x, this.snowmanPosition.z);
        figure.position.copy(this.snowmanPosition);
        const { bell, cane, cone } = christmasProps(this.owner, q.detail);
        bell.position.set(-0.78, height(-0.78, 1.3) + 0.118, 1.33);
        cane.position.set(-1.09, height(-1.09, 1.19) + 0.17, 1.19);
        cane.rotation.z = -0.23;
        cone.position.set(0.88, height(0.88, 1.39) + 0.035, 1.39);
        cone.rotation.x = 0.90;
        this.props.add(figure, bell, cane, cone);
        const paper = this.owner.own(new MeshStandardMaterial({ color: 0xf4ddb0, roughness: 0.82, side: 2 }));
        const geometry = this.owner.own(new PlaneGeometry(0.115, 0.156));
        const back = new Mesh(geometry, paper);
        const front = new Mesh(geometry, paper);
        back.position.x = front.position.x = 0.0575;
        front.position.z = 0.002;
        this.cardPage.add(front);
        this.card.add(back, this.cardPage);
        this.card.position.set(-0.14, height(-0.14, 1.46) + 0.085, 1.46);
        this.card.rotation.y = -0.23;
        this.setCardOpening(0.48);
        this.props.add(this.card);
        this.groundGroup.add(this.props);
      }
      this.particleCapacity = q.particles;
      const buffer = this.owner.own(new BufferGeometry());
      buffer.setAttribute('position', new Float32BufferAttribute(new Float32Array(q.particles * 3), 3));
      this.sparkles = new Points(buffer, this.owner.own(new PointsMaterial({ color: new Color(0xffc26f).multiplyScalar(2.5),
        size: 0.016, transparent: true, opacity: 0.8, depthWrite: false })));
      this.sparkles.frustumCulled = false;
      this.sparkles.visible = false;
      this.groundGroup.add(this.sparkles);
      this.sequence = previous?.sequence ?? 1;
      this.lastGift = previous?.lastGift;
      this.blessing = previous?.blessing ?? this.blessing;
      this.configure(settings);
      this.update(previous?.time ?? 0);
      this.buildMs = performance.now() - start;
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  private readonly key: string;
  static key(tree: TreeModel, environment: WinterEnvironment | undefined, settings: Readonly<Settings>) {
    return [tree.signature, environment?.layout?.signature, settings.decorationSeed, settings.decorationTheme, settings.bulbTheme].join('|');
  }
  matches(tree: TreeModel, settings: Readonly<Settings>) {
    return this.key === DecorationSystem.key(tree, this.environment, settings) && this.settings.quality === settings.quality;
  }

  configure(settings: Readonly<Settings>) {
    const pickableVisibility = settings.decorationsEnabled && settings.environmentEnabled && settings.giftsEnabled;
    const pickablesChanged = pickableVisibility !== (this.unregister.length > 0);
    this.settings = settings;
    const enabled = settings.decorationsEnabled;
    this.treeGroup.visible = enabled;
    this.groundGroup.visible = enabled && settings.environmentEnabled;
    this.ornaments.visible = settings.ornamentsEnabled;
    this.bulbs.group.visible = settings.fairyLightsEnabled;
    this.bulbs.practicals.forEach(light => {
      light.intensity = 0.36 * settings.fairyLightIntensity;
      light.visible = settings.practicalLightsEnabled && light.intensity > 0;
    });
    this.top.frame.visible = settings.starEnabled;
    this.props.visible = settings.propsEnabled;
    this.configureDebug(enabled && settings.debug && settings.decorationBounds);
    this.bulbs.uniforms.mode.value = lightAnimations.indexOf(settings.fairyLightAnimation);
    this.bulbs.uniforms.intensity.value = settings.fairyLightIntensity;
    for (const gift of this.gifts.values()) gift.group.visible = settings.giftsEnabled;
    if (!pickablesChanged) return;
    this.unregister.forEach(remove => remove());
    this.unregister = [];
    const environment = this.environment;
    if (pickableVisibility && environment) {
      for (const gift of this.gifts.values()) if (!this.supported.has(gift.placement.id)) {
        this.unregister.push(environment.registerPickable(gift.group));
      }
    } else this.hover(undefined);
  }

  private configureDebug(show: boolean) {
    if (!show) {
      this.debug?.dispose();
      this.debug = undefined;
      return;
    }
    if (this.debug) return;
    const owner = this.debug = new ResourceManager();
    const crown = new Group(), ground = new Group();
    this.treeGroup.add(crown);
    this.groundGroup.add(ground);
    owner.defer(() => { crown.removeFromParent(); ground.removeFromParent(); });
    crown.add(ornamentsDebug(owner, this.layout));
    const path = owner.own(new BufferGeometry().setFromPoints(this.layout.bulbs.map(bulb => bulb.anchor)));
    crown.add(new Line(path, owner.own(new LineBasicMaterial({ color: 0xffc266 }))));
    for (const gift of this.layout.gifts) ground.add(owner.own(new Box3Helper(gift.bounds, 0xe4a4ff)));
  }

  get characterInterfaces() {
    const layout = this.environment?.layout;
    return {
      giftBounds: this.layout.gifts.map(gift => ({ id: gift.id, bounds: gift.bounds.clone() })),
      ornamentBounds: this.layout.ornaments.map(({ id, position, radius }) => ({ id, position: position.clone(), radius })),
      bulbs: this.layout.bulbs.map(({ id, position }) => ({ id, position: position.clone() })),
      spawn: layout?.characterSpawn, terrain: layout?.terrain, path: layout?.path,
    };
  }

  get heroGift() {
    return this.layout.gifts.find(gift => gift.id === 'gift-2') ?? this.layout.gifts.find(gift => !this.supported.has(gift.id));
  }

  setLightingSequence(progress: number) {
    if (Number.isFinite(progress)) this.sequence = Math.max(0, Math.min(1, progress));
  }

  setCardOpening(progress: number) {
    if (Number.isFinite(progress)) this.cardPage.rotation.y = Math.max(0, Math.min(1, progress)) * Math.PI;
  }

  setGreeting(content: string) { this.blessing = content; }
  get greeting() { return this.blessing; }

  toggleGift(id: string, reduced = false) {
    const state = this.states.get(id);
    if (!state || this.supported.has(id) || !this.groundGroup.visible || !this.settings.giftsEnabled) return;
    const target = state.target === 0 ? 1 : 0;
    this.states.set(id, { from: reduced ? target : giftProgress(state, this.time), target, since: this.time });
    this.lastGift = reduced ? undefined : id;
    this.update(this.time);
    return { id, opened: target === 1, greeting: this.blessing, position: this.gifts.get(id)!.group.position.clone() };
  }

  pick(x: number, y: number, camera: Camera) {
    if (!this.environment) return undefined;
    this.ray.setFromCamera(this.pointer.set(x, y), camera);
    const objects = [...this.environment.pickables()].filter(object => object.userData.giftId);
    let hit: Object3D | null | undefined = this.ray.intersectObjects(objects, true)[0]?.object;
    while (hit && !hit.userData.giftId) hit = hit.parent;
    return hit?.userData.giftId as string | undefined;
  }

  hover(id?: string) {
    if (id === this.hovered) return;
    if (this.hovered) this.gifts.get(this.hovered)?.highlight(false);
    if (id) this.gifts.get(id)?.highlight(true);
    this.hovered = id;
    return true;
  }

  get castsGiftShadows() {
    return this.groundGroup.visible && this.settings.giftsEnabled && this.giftCount > 0
      && qualityPresets[this.settings.quality].decorations.detail > 1;
  }

  get continuous() {
    return this.treeGroup.visible && ((this.bulbs.group.visible && this.settings.fairyLightAnimation !== 'Static') ||
      this.top.frame.visible || [...this.states.values()].some(state => this.time < state.since + giftDuration && state.from !== state.target));
  }

  update(time: number, camera?: Camera, film?: { bulbs: number; star: number; gift: number; sparkles: number }) {
    if (!Number.isFinite(Math.fround(time))) return;
    this.time = time;
    this.bulbs.uniforms.clock.value = time;
    this.bulbs.uniforms.sequence.value = film?.bulbs ?? this.sequence;
    this.bulbs.uniforms.mode.value = film ? 4 : lightAnimations.indexOf(this.settings.fairyLightAnimation);
    this.top.gold.emissiveIntensity = (0.48 + 0.08 * Math.sin(time * 1.22)) * (film?.star ?? 1);
    if (camera) {
      const view = this.bearing.copy(camera.position).sub(this.top.frame.position).normalize();
      const facing = -0.24;
      const alignment = view.x * Math.sin(facing) + view.z * Math.cos(facing);
      this.top.flare.material.opacity = Math.max(0, alignment) ** 8 * (0.36 + 0.08 * Math.sin(time * 1.22)) * (film?.star ?? 1);
    }
    const hero = film ? this.heroGift?.id : undefined;
    for (const [id, gift] of this.gifts) gift.update(film ? id === hero ? film.gift : 0 : giftProgress(this.states.get(id)!, time));
    const id = film ? hero : this.lastGift;
    const state = id ? this.states.get(id) : undefined;
    const age = film ? (time - 69) / 6 : state ? time - state.since : -1;
    this.sparkles.visible = Boolean((film ? film.sparkles > 0 : state?.target && age >= 0 && age < 1.35)
      && this.settings.giftsEnabled && this.settings.particlesEnabled);
    if (id && this.sparkles.visible) {
      const origin = this.gifts.get(id)!.placement;
      const data = this.sparkles.geometry.getAttribute('position');
      this.sparkles.material.opacity = (film?.sparkles ?? Math.sin(Math.PI * age / 1.35)) * 0.88;
      for (let i = 0; i < this.particleCapacity; i++) {
        const rng = new SeededRandom(this.layout.seed).fork(i);
        const angle = rng.range(0, Math.PI * 2);
        const radius = age * rng.range(0.025, 0.18);
        data.setXYZ(i, origin.position.x + Math.cos(angle) * radius,
          origin.position.y + origin.size.y + age * rng.range(0.14, 0.46), origin.position.z + Math.sin(angle) * radius);
      }
      data.needsUpdate = true;
    }
  }

  camera(profile: CameraProfile): CameraProfile {
    const presets = { ...profile.presets };
    const pose = (name: string, target: Vector3, direction: Vector3, distance: number) => {
      presets[name] = { target, direction: direction.normalize(), focusScale: 0.72,
        distance: aspect => distance * Math.max(1, 0.58 / aspect) };
    };
    const overview = presets[profile.defaultPreset];
    presets.decorated = { ...overview, target: overview.target.clone().add(new Vector3(0, -0.24, 0)),
      distance: aspect => overview.distance(aspect) * 1.045 };
    const visible = this.layout.ornaments.slice(0, qualityPresets[this.settings.quality].decorations.ornaments);
    const facing = (p: Vector3) => new Vector3(p.x, 0.18, p.z).normalize();
    for (const [name, finish] of [['ornament', -1], ['gold', 1], ['glass', 0], ['silver', 2], ['pattern', 4]] as const) {
      const item = visible.filter(p => finish < 0 || p.finish === finish).sort((a, b) => b.position.z - a.position.z)[0];
      if (item) pose(name, item.position, facing(item.position), 0.54);
    }
    const bulb = this.layout.bulbs.filter(p => p.position.y > 1.6).sort((a, b) => b.position.z - a.position.z)[0];
    if (bulb) pose('lights', bulb.position, facing(bulb.position), 0.57);
    const top = this.top.frame.position;
    pose('star-front', top, new Vector3(-0.19, 0.04, 1), 1.12);
    pose('star-side', top, new Vector3(1, 0.08, 0.20), 0.98);
    pose('star-back', top, new Vector3(0.16, 0.12, -1), 1.12);
    const gift = this.heroGift;
    if (gift && this.settings.environmentEnabled) {
      pose('gifts', new Vector3(0, 0.28, 1.11), new Vector3(-0.25, 0.40, 1), 3.1);
      pose('ribbon', gift.position.clone().add(new Vector3(0, gift.size.y + 0.09, 0)), new Vector3(-0.28, 0.76, 1), 0.91);
      pose('open-gift', gift.position.clone().add(new Vector3(0, gift.size.y + 0.21, 0)), new Vector3(-0.18, 0.47, 1), 1.07);
      pose('snowman', this.snowmanPosition.clone().add(new Vector3(0, 0.30, 0)), new Vector3(-0.16, 0.14, 1), 1.31);
      pose('props', new Vector3(-0.87, 0.23, 1.28), new Vector3(-0.23, 0.29, 1), 2.06);
    }
    const boxes = this.layout.gifts.map(gift => gift.bounds.clone().expandByScalar(.08));
    return { ...profile, presets, avoidObstacles: position => {
      profile.avoidObstacles?.(position);
      if (!this.groundGroup.visible || !this.settings.giftsEnabled) return;
      for (const box of boxes) if (box.containsPoint(position)) position.y = box.max.y;
    } };
  }

  get statistics() {
    const enabled = this.treeGroup.visible;
    let draws = 0, triangles = 0;
    for (const group of [this.treeGroup, this.groundGroup]) group.traverseVisible(object => {
      if (object instanceof Mesh) {
        draws++;
        triangles += (object.geometry.index?.count ?? object.geometry.attributes.position.count) / 3 *
          ('count' in object ? Number(object.count) : 1);
      }
    });
    return { seed: this.layout.seed, signature: this.layout.signature, theme: this.layout.theme,
      quality: this.settings.quality, animation: this.settings.fairyLightAnimation, draws, triangles,
      ornaments: enabled && this.ornaments.visible ? Math.min(this.layout.ornaments.length, qualityPresets[this.settings.quality].decorations.ornaments) : 0,
      valid: this.layout.ornaments.length, rejected: this.layout.rejected, collisions: this.layout.collisions,
      bulbs: enabled && this.bulbs.group.visible ? this.bulbs.count : 0,
      practicals: enabled && this.bulbs.group.visible ? this.bulbs.practicals.filter(light => light.visible).length : 0,
      gifts: this.groundGroup.visible && this.settings.giftsEnabled ? this.giftCount : 0,
      pickables: this.unregister.length, time: this.time, buildMs: this.buildMs,
      giftStates: Object.fromEntries([...this.states].map(([id, state]) => [id, giftProgress(state, this.time)])),
    };
  }

  dispose() {
    this.unregister.forEach(remove => remove());
    this.unregister = [];
    this.treeGroup.removeFromParent();
    this.groundGroup.removeFromParent();
    this.debug?.dispose();
    this.owner.dispose();
  }
}
