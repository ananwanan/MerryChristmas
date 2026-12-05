import { CatmullRomCurve3, MathUtils, Vector3 } from 'three';
import type { CameraProfile } from '../camera/CameraManager';

const { smoothstep, lerp } = MathUtils;

const shots = [
  { at: 0, until: 24, names: ['wide', 'winter', 'cinematic', 'clearing'], fov: 36, depth: .35 },
  { at: 24, until: 28, names: ['macro'], fov: 33, depth: .68 },
  { at: 28, until: 31, names: ['snow'], fov: 33, depth: .63 },
  { at: 31, until: 34, names: ['glass'], fov: 34, depth: .62 },
  { at: 34, until: 36, names: ['gold'], fov: 34, depth: .62 },
  { at: 36, until: 46, names: ['star-ascent', 'star-front'], fov: 36, depth: .45 },
  { at: 46, until: 66, names: ['coco-overview', 'coco-portrait', 'coco-sleeping'], fov: 37, depth: .54 },
  { at: 66, until: 77, names: ['gifts', 'open-gift'], fov: 36, depth: .51 },
  { at: 77, until: 90, names: ['clearing', 'winter', 'wide'], fov: 38, depth: .27 },
];

export function sampleStory(time: number) {
  return {
    bulbs: smoothstep(time, 10, 23),
    ribbon: .05 + .95 * smoothstep(time, 17, 36),
    ribbonCoverage: smoothstep(time, 17, 42),
    star: .05 + .95 * smoothstep(time, 38, 44),
    gift: smoothstep(time, 67, 72),
    sparkles: smoothstep(time, 69, 72) * (1 - smoothstep(time, 72, 77)),
    warmth: .63 + .37 * smoothstep(time, 9, 24),
    moon: .9 + .1 * smoothstep(time, 0, 12),
    fog: 1.13 - .13 * smoothstep(time, 6, 25),
    windows: .88 + .12 * smoothstep(time, 12, 21),
    lanterns: .88 + .12 * smoothstep(time, 2, 10),
    aurora: .76 + .24 * smoothstep(time, 9, 35),
    snow: .68 + .32 * smoothstep(time, 4, 21),
    bloom: .88 + .12 * smoothstep(time, 10, 25) - .22 * smoothstep(time, 37, 43) * (1 - smoothstep(time, 45, 48)),
    greeting: smoothstep(time, 82, 88),
    exposure: lerp(.84, 1, smoothstep(time, 5, 22)),
  };
}

export class ChristmasNightCamera {
  private readonly position = new Vector3();
  private readonly target = new Vector3();
  private readonly aim = new Vector3();
  private aspect = 0;
  private profile?: CameraProfile;
  private paths: { eye: CatmullRomCurve3; aim: CatmullRomCurve3 }[] = [];

  sample(time: number, profile: CameraProfile, aspect: number, coco: boolean) {
    if (this.profile !== profile || this.aspect !== aspect) this.build(profile, aspect);
    let index = shots.length - 1;
    while (index > 0 && time < shots[index].at) index--;
    const shot = shots[index];
    const path = this.paths[shot.at === 46 && !coco ? shots.length : index];
    const phase = smoothstep(time, shot.at, shot.until);
    path.eye.getPointAt(phase, this.position);
    path.aim.getPoint(phase, this.target);
    profile.constrain?.(this.position, shot.at === 46 && coco ? 'coco-overview' : shot.names[0]);
    this.aim.subVectors(this.target, this.position);
    const focus = this.aim.length() * (shot.names.length === 1 ? lerp(1.16, .99, phase) : 1);
    const fade = 1 - Math.min(smoothstep(time, shot.at, shot.at + (index === 0 ? 2 : .24)),
      index === shots.length - 1 ? 1 : 1 - smoothstep(time, shot.until - .24, shot.until));
    return { position: this.position, target: this.target,
      fov: shot.fov, near: profile.near, far: profile.far, focus,
      focusScale: shot.depth, fade };
  }

  private build(profile: CameraProfile, aspect: number) {
    this.aspect = aspect;
    this.profile = profile;
    this.paths = [...shots, { names: ['gifts', 'clearing'] }].map(shot => {
      const eyes: Vector3[] = [];
      const targets: Vector3[] = [];
      for (const name of shot.names) {
        const pose = (name === 'star-ascent' ? profile.presets['star-front'] : profile.presets[name])
          ?? profile.presets.clearing ?? profile.presets[profile.defaultPreset];
        const eye = pose.target.clone().addScaledVector(pose.direction, pose.distance(aspect));
        const target = pose.target.clone();
        if (name === 'wide') {
          const portrait = 1 - smoothstep(aspect, .5, .74);
          eye.addScaledVector(pose.direction, pose.distance(aspect) * .15 * portrait);
          target.x += .75 * portrait;
        }
        if (name === 'star-ascent') {
          eye.add(new Vector3(-.8, -1.6, 2.4));
          target.y -= 1.3;
        }
        profile.constrain?.(eye, name);
        // Distinct samples keep arc-length mapping well-defined when a preset is unavailable.
        const previous = eyes.at(-1);
        if (previous && eye.equals(previous)) eye.x += .02;
        eyes.push(eye);
        targets.push(target);
      }
      if (eyes.length === 1) {
        const radial = eyes[0].clone().sub(targets[0]);
        eyes.push(eyes[0].clone().add(new Vector3(radial.z, .08, -radial.x).multiplyScalar(.19)));
        targets.push(targets[0].clone());
      }
      return { eye: new CatmullRomCurve3(eyes), aim: new CatmullRomCurve3(targets) };
    });
  }
}
