import './style.css';
import { startFoundationScene } from './scene/foundation';

const canvas = document.querySelector('canvas')!;
const status = document.querySelector<HTMLParagraphElement>('#render-status')!;

try {
  const dispose = startFoundationScene(canvas);
  window.addEventListener('pagehide', (event) => {
    if (!event.persisted) dispose();
  });
  import.meta.hot?.dispose(dispose);
} catch (error) {
  canvas.hidden = true;
  status.textContent = 'The 3D scene could not start. Try a browser with WebGL 2 enabled.';
  status.hidden = false;
  console.warn('3D scene initialization failed', error);
}
