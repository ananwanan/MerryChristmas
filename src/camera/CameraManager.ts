import { PerspectiveCamera, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export interface CameraState {
  position: [number, number, number];
  target: [number, number, number];
  quaternion: [number, number, number, number];
}

export interface CameraPose {
  readonly target: Vector3;
  readonly direction: Vector3;
  readonly focusScale?: number;
  distance(aspect: number): number;
}

export interface CameraProfile {
  readonly defaultPreset: string;
  readonly presets: Readonly<Record<string, CameraPose>>;
  readonly minDistance: number;
  readonly maxDistance: number;
  readonly minPolarAngle: number;
  readonly maxPolarAngle: number;
  readonly near: number;
  readonly far: number;
  constrain?(position: Vector3, preset: string): void;
}

const fallbackCamera: CameraProfile = {
  defaultPreset: 'default',
  presets: {
    default: {
      target: new Vector3(), direction: new Vector3(0, 0.3, 1).normalize(),
      distance: () => 10,
    },
  },
  minDistance: 4.5, maxDistance: 24, minPolarAngle: 0.35,
  maxPolarAngle: Math.PI / 2 - 0.04, near: 0.1, far: 60,
};

export class CameraManager {
  readonly camera = new PerspectiveCamera(35, 1, 0.1, 60);
  readonly controls: OrbitControls;
  private profile = fallbackCamera;
  private preset = fallbackCamera.defaultPreset;
  private fittedDistance = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.enablePan = false;
    this.setProfile();
  }

  get presetName() { return this.preset; }
  get focusDistance() { return this.camera.position.distanceTo(this.controls.target); }
  get focusScale() { return this.profile.presets[this.preset].focusScale ?? 0.35; }

  setProfile(profile = fallbackCamera, preservePose = false) {
    this.profile = profile;
    Object.assign(this.controls, {
      minDistance: profile.minDistance, maxDistance: profile.maxDistance,
      minPolarAngle: profile.minPolarAngle, maxPolarAngle: profile.maxPolarAngle,
    });
    this.camera.near = profile.near;
    this.camera.far = profile.far;
    this.camera.updateProjectionMatrix();
    if (preservePose && Object.hasOwn(profile.presets, this.preset)) {
      this.fittedDistance = this.distance();
      this.update(0);
    } else this.reset();
  }

  resize(width: number, height: number) {
    const aspect = width / height;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    const distance = this.distance();
    const ratio = distance / this.fittedDistance;
    this.camera.position.sub(this.controls.target).multiplyScalar(ratio).add(this.controls.target);
    this.fittedDistance = distance;
    this.update(0);
  }

  reset() {
    this.selectPreset(this.profile.defaultPreset);
  }

  selectPreset(name: string) {
    if (!Object.hasOwn(this.profile.presets, name)) throw new Error('Unknown camera preset: ' + name);
    this.preset = name;
    const { target, direction } = this.profile.presets[name];
    this.fittedDistance = this.distance();
    this.clearMomentum();
    this.controls.target.copy(target);
    this.camera.position.copy(target).addScaledVector(direction, this.fittedDistance);
    this.update(0);
  }

  get state(): CameraState {
    return {
      position: this.camera.position.toArray(),
      target: this.controls.target.toArray(),
      quaternion: this.camera.quaternion.toArray(),
    };
  }

  restore(state: CameraState) {
    this.clearMomentum();
    this.controls.target.fromArray(state.target);
    this.camera.position.fromArray(state.position);
    this.update(0);
  }

  update(delta: number) {
    this.controls.update(delta);
    if (this.profile.constrain) {
      this.profile.constrain(this.camera.position, this.preset);
      this.camera.lookAt(this.controls.target);
    }
  }
  dispose() { this.controls.dispose(); }

  private clearMomentum() {
    this.controls.enableDamping = false;
    this.controls.update(0);
    this.controls.enableDamping = true;
  }

  private distance() { return this.profile.presets[this.preset].distance(this.camera.aspect); }
}
