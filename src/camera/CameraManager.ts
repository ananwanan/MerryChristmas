import { PerspectiveCamera, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export interface CameraState {
  position: [number, number, number];
  target: [number, number, number];
  quaternion: [number, number, number, number];
}

export class CameraManager {
  readonly camera = new PerspectiveCamera(35, 1, 0.1, 60);
  readonly controls: OrbitControls;
  private readonly target = new Vector3(0, 1.37, 0);
  private readonly direction = new Vector3(0, 3.2, 10).normalize();
  private fittedDistance = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.enablePan = false;
    this.controls.minDistance = 4.5;
    this.controls.maxDistance = 24;
    this.controls.minPolarAngle = 0.35;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.04;
    this.reset();
  }

  resize(width: number, height: number) {
    const aspect = width / height;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    const distance = this.distance();
    const ratio = distance / this.fittedDistance;
    this.camera.position.sub(this.controls.target).multiplyScalar(ratio).add(this.controls.target);
    this.fittedDistance = distance;
    this.controls.update(0);
  }

  reset() {
    this.fittedDistance = this.distance();
    this.clearMomentum();
    this.controls.target.copy(this.target);
    this.camera.position.copy(this.target).addScaledVector(this.direction, this.fittedDistance);
    this.controls.update(0);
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
    this.controls.update(0);
  }

  update(delta: number) { this.controls.update(delta); }
  dispose() { this.controls.dispose(); }

  private clearMomentum() {
    this.controls.enableDamping = false;
    this.controls.update(0);
    this.controls.enableDamping = true;
  }

  private distance() { return Math.max(9.35, 8.8 / Math.max(0.4, this.camera.aspect)); }
}
