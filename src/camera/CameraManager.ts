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
  avoidObstacles?(position: Vector3): void;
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
  private orbiting = false;
  private flight?: { start: number; eye: Vector3; aim: Vector3 };
  private fittedDistance = 0;
  private filmLens?: { focus: number; focusScale: number };

  constructor(canvas: HTMLCanvasElement) {
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    const stop = () => { this.flight = undefined; this.orbiting = true; };
    this.controls.addEventListener('start', stop);
    this.controls.enablePan = false;
    this.setProfile();
  }

  get presetName() { return this.preset; }
  get mode() { return this.filmLens ? 'Cinematic' : 'Explore'; }
  get focusDistance() { return this.filmLens?.focus ?? this.camera.position.distanceTo(this.controls.target); }
  get focusScale() { return this.filmLens?.focusScale ?? this.profile.presets[this.preset].focusScale ?? 0.35; }

  applyFilm(frame: { position: Vector3; target: Vector3; fov: number; near: number; far: number;
    focus: number; focusScale: number }) {
    this.flight = undefined;
    if (!this.filmLens) this.clearMomentum();
    this.filmLens = frame;
    this.controls.enabled = false;
    const { camera } = this;
    camera.position.copy(frame.position);
    camera.lookAt(frame.target);
    this.controls.target.copy(frame.target);
    camera.fov = frame.fov;
    camera.near = frame.near;
    camera.far = frame.far;
    camera.updateProjectionMatrix();
  }

  releaseFilm(preservePose = false) {
    if (!this.filmLens) return;
    this.filmLens = undefined;
    this.controls.enabled = true;
    this.camera.fov = 35;
    this.camera.updateProjectionMatrix();
    this.setProfile(this.profile, preservePose);
  }

  setProfile(profile = fallbackCamera, preservePose = false) {
    this.flight = undefined;
    this.orbiting = false;
    this.profile = profile;
    Object.assign(this.controls, {
      minDistance: profile.minDistance, maxDistance: profile.maxDistance,
      minPolarAngle: profile.minPolarAngle, maxPolarAngle: profile.maxPolarAngle,
    });
    if (this.filmLens) return;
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
    if (this.filmLens) return;
    const distance = this.distance();
    const ratio = distance / this.fittedDistance;
    this.camera.position.sub(this.controls.target).multiplyScalar(ratio).add(this.controls.target);
    this.fittedDistance = distance;
    this.update(0);
  }

  reset() {
    this.selectPreset(this.profile.defaultPreset);
  }

  selectPreset(name: string, animate = false) {
    this.flight = undefined;
    if (!Object.hasOwn(this.profile.presets, name)) throw new Error('Unknown camera preset: ' + name);
    this.orbiting = false;
    this.preset = name;
    const { target, direction } = this.profile.presets[name];
    this.fittedDistance = this.distance();
    this.clearMomentum();
    if (animate) {
      this.flight = { start: performance.now(), eye: this.camera.position.clone(), aim: this.controls.target.clone() };
      return;
    }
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
    if (this.filmLens) return;
    if (this.flight) {
      const { start, eye, aim } = this.flight;
      const t = Math.min(1, (performance.now() - start) / 1100);
      const u = t * t * (3 - 2 * t);
      const { target, direction } = this.profile.presets[this.preset];
      this.controls.target.lerpVectors(aim, target, u);
      const destination = target.clone().addScaledVector(direction, this.fittedDistance);
      const position = this.camera.position.lerpVectors(eye, destination, u);
      position.y += Math.sin(Math.PI * u) * Math.min(2, eye.distanceTo(destination) * .28);
      // Swing around the trunk on cross-tree moves instead of crossing its axis.
      if (eye.x * destination.x + eye.z * destination.z < 0) {
        const from = Math.atan2(eye.x, eye.z);
        const arc = Math.atan2(destination.x, destination.z) - from;
        const angle = from + u * Math.atan2(Math.sin(arc), Math.cos(arc));
        const distance = (1 - u) * Math.hypot(eye.x, eye.z) + u * Math.hypot(destination.x, destination.z);
        position.x = Math.sin(angle) * distance;
        position.z = Math.cos(angle) * distance;
      }
      const radius = Math.hypot(position.x, position.z);
      const clearance = Math.max(0, 2.2 - position.y * .35) * Math.min(1, 8 * u, 8 * (1 - u));
      if (radius < clearance && radius > 0) {
        position.x *= clearance / radius;
        position.z *= clearance / radius;
      }
      if (t === 1) this.flight = undefined;
    }
    this.controls.update(delta);
    if (this.orbiting || this.flight) this.profile.avoidObstacles?.(this.camera.position);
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
