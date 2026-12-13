import type { Engine } from '../core/Engine';
import type { Card } from '../personalization/config';
import { photograph } from '../greeting/GreetingRenderer';

export function download(blob: Blob, name: string) {
  const link = document.createElement('a');
  link.download = name;
  link.href = URL.createObjectURL(blob);
  setTimeout(() => URL.revokeObjectURL(link.href), 3000);
  link.click();
}

let busy = false;
export async function downloadPhotograph(
  current: Engine,
  target: string,
  card: boolean,
  includeGreeting: boolean,
  c: Card,
  signal: AbortSignal,
) {
  if (busy) throw Error('Export in progress');
  busy = true;
  let image: HTMLCanvasElement | undefined;
  try {
    const size = card ? c.size : target;
    const [w, h] = size ? size.split('x').map(Number) : [current.renderer.width, current.renderer.height];
    await document.fonts?.ready.catch(() => undefined);
    if (signal.aborted) return;
    image = (card || includeGreeting ? photograph(current, c, w, h) : current.photograph(w, h)).canvas;
    const blob = await new Promise<Blob | null>((resolve) => image!.toBlob(resolve, 'image/png'));
    if (!blob) throw Error('PNG encoding failed');
    if (!signal.aborted) download(blob, 'Christmas-' + w + 'x' + h + '.png');
  } finally {
    if (image) image.width = 0;
    busy = false;
  }
}
