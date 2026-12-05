import { ChristmasNightCamera, sampleStory } from './ChristmasNight';
import { CinematicTimeline } from './CinematicTimeline';
import type { CameraManager, CameraState } from '../camera/CameraManager';
import { ChristmasTreeScene } from '../scene/tree/ChristmasTreeScene';

export class CinematicDirector {
  readonly timeline = new CinematicTimeline();
  private readonly path = new ChristmasNightCamera();
  private previous?: CameraState;
  private scene?: ChristmasTreeScene;
  fade = 0;
  greeting = 0;
  story = sampleStory(0);

  get active() { return this.scene !== undefined; }
  get assetsReady() { return this.scene?.coco?.ready; }

  enter(scene: unknown, camera: CameraManager) {
    if (!(scene instanceof ChristmasTreeScene) || scene.id !== 'winter') return false;
    if (!this.active) {
      this.previous = camera.state;
      this.scene = scene;
    }
    return true;
  }

  exit(camera: CameraManager, elapsed: number, keepView = false) {
    if (!this.scene) return;
    this.scene.setFilm(undefined, elapsed);
    this.scene = undefined;
    this.timeline.stop();
    camera.releaseFilm(keepView);
    if (!keepView && this.previous) camera.restore(this.previous);
    this.previous = undefined;
  }

  sample(camera: CameraManager, delta: number) {
    const scene = this.scene;
    const profile = scene?.cameraProfile;
    if (!scene || !profile) return;
    this.timeline.advance(delta);
    const time = this.timeline.time;
    const frame = this.path.sample(time, profile, camera.camera.aspect, !!scene.coco?.visible);
    camera.applyFilm(frame);
    this.story = sampleStory(time);
    scene.setFilm(this.story, 0, this.timeline.state === 'complete');
    this.fade = frame.fade;
    this.greeting = this.story.greeting;
    return this.story;
  }
}
