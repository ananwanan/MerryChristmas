import './style.css';
import './ui/experience.css';

let disposed = false;
let cleanup: (() => void) | undefined;
import.meta.hot?.dispose(() => {
  disposed = true;
  cleanup?.();
});

void import('./app/Application').then(({ Application }) => {
  if (disposed) return;
  const app = Application.mount(document.querySelector('main')!);
  cleanup = () => app.dispose();
}).catch((error: unknown) => {
  if (disposed) return;
  document.querySelector('canvas')!.hidden = true;
  const status = document.querySelector<HTMLElement>('#render-status')!;
  status.textContent = 'The 3D scene could not load. Reload the page to try again.';
  status.hidden = false;
  console.warn('Application module could not load', error);
});
